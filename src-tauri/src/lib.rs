use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::Write,
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri::State;
use tauri_plugin_dialog::DialogExt;
use tempfile::NamedTempFile;
use uuid::Uuid;

mod commands;

const DEFAULT_DOCUMENT: &str = "# 新建演示文稿\n\n## 第一部分\n\n在这里开始编写 Markdown 内容。\n\n## 第二部分\n\n使用二级标题创建新的演示页面。\n";
const DEFAULT_SHAPE_GRAPHICS: &str = "schemaVersion: 1\nslides: {}\n";
const DEFAULT_MOTION_DOCUMENT: &str = "schemaVersion: 2\nslides: {}\ncontentPositions: {}\n";
const DEFAULT_THEME: &str = r##"schemaVersion: 1
name: classroom
colors:
  background: "#ffffff"
  foreground: "#1a2437"
  accent: "#2563c9"
  surface: "#f4f7fb"
  muted: "#667085"
  border: "#ccd4df"
  codeBackground: "#f3f5f8"
typography:
  headingFont: 'Inter, "Noto Sans SC", system-ui, sans-serif'
  bodyFont: 'Inter, "Noto Sans SC", system-ui, sans-serif'
"##;
const DEFAULT_LAYOUT: &str = "schemaVersion: 1\nname: cover\n";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectManifest {
    schema_version: u32,
    id: String,
    name: String,
    main_document: String,
    default_theme: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectSnapshot {
    path: String,
    manifest: ProjectManifest,
    content: String,
    theme: String,
    shape_graphics: String,
    motion_document: String,
    assets: HashMap<String, String>,
    themes: Vec<ProjectThemeEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectThemeEntry {
    path: String,
    name: String,
    content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectAsset {
    path: String,
    data_url: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ShapeGraphicDocument {
    schema_version: u32,
    #[serde(default)]
    slides: HashMap<String, ShapeGraphicSlide>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ShapeGraphicSlide {
    #[serde(default)]
    instances: Vec<ShapeGraphicInstance>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ShapeGraphicInstance {
    id: String,
    component_id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    #[serde(default)]
    z_index: i32,
    #[serde(default)]
    text_bindings: Vec<ShapeGraphicTextBinding>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ShapeGraphicTextBinding {
    shape_id: String,
    text: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MotionDocument {
    schema_version: u32,
    #[serde(default)]
    slides: HashMap<String, serde_yaml::Value>,
    #[serde(default)]
    content_positions: HashMap<String, serde_yaml::Value>,
}

pub(crate) struct OpenProject {
    pub(crate) root: PathBuf,
    manifest: ProjectManifest,
    saved_content: String,
    saved_theme: String,
    saved_shape_graphics: String,
    saved_motion_document: String,
    saved_manifest: String,
}

#[derive(Default)]
pub(crate) struct ProjectRuntime(pub(crate) Mutex<Option<OpenProject>>);

fn validate_project_name(name: &str) -> Result<(), String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 64 {
        return Err("项目名称不能为空且不能超过 64 个字符。".to_string());
    }
    if trimmed.ends_with('.')
        || trimmed
            .chars()
            .any(|character| character.is_control() || "<>:\"/\\|?*".contains(character))
    {
        return Err("项目名称包含文件系统不支持的字符。".to_string());
    }
    Ok(())
}

fn validate_relative_path(value: &str, markdown: bool) -> Result<(), String> {
    let path = Path::new(value);
    if value.is_empty()
        || value.contains('\\')
        || value.contains(':')
        || path.is_absolute()
        || value
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == "..")
        || path
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
        || (markdown && path.extension().and_then(|extension| extension.to_str()) != Some("md"))
    {
        return Err("项目清单包含无效的项目内相对路径。".to_string());
    }
    Ok(())
}

fn validate_manifest(manifest: &ProjectManifest) -> Result<(), String> {
    if manifest.schema_version != 1 {
        return Err(format!("不支持项目格式版本 {}。", manifest.schema_version));
    }
    validate_project_name(&manifest.name)?;
    Uuid::parse_str(&manifest.id).map_err(|_| "项目 ID 无效。".to_string())?;
    validate_relative_path(&manifest.main_document, true)?;
    validate_relative_path(&manifest.default_theme, false)?;
    Ok(())
}

fn resolve_existing_project_file(root: &Path, relative: &str) -> Result<PathBuf, String> {
    validate_relative_path(relative, false)?;
    let candidate = root.join(relative);
    let resolved = fs::canonicalize(candidate)
        .map_err(|error| format!("无法读取项目文件“{relative}”：{error}"))?;
    if !resolved.starts_with(root) || !resolved.is_file() {
        return Err(format!("项目文件“{relative}”不在项目目录中。"));
    }
    Ok(resolved)
}

fn is_graphic_identifier(value: &str, max_length: usize) -> bool {
    !value.is_empty()
        && value.len() <= max_length
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._:-".contains(&byte))
}

fn is_component_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 80
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
}

fn validate_shape_graphics_document(source: &str) -> Result<(), String> {
    let document: ShapeGraphicDocument =
        serde_yaml::from_str(source).map_err(|error| format!("页面图形 YAML 无效：{error}"))?;
    if document.schema_version != 1 {
        return Err("不支持页面图形文档格式版本。".to_string());
    }
    if document.slides.len() > 500 {
        return Err("页面图形文档不能包含超过 500 张幻灯片。".to_string());
    }

    let mut instance_ids = HashSet::new();
    for (slide_id, slide) in document.slides {
        if !is_graphic_identifier(&slide_id, 128) {
            return Err("页面图形文档包含无效的幻灯片 ID。".to_string());
        }
        if slide.instances.len() > 100 {
            return Err("单页形状组件实例不能超过 100 个。".to_string());
        }
        for instance in slide.instances {
            Uuid::parse_str(&instance.id).map_err(|_| "形状组件实例 ID 无效。".to_string())?;
            if !instance_ids.insert(instance.id) {
                return Err("形状组件实例 ID 必须在文档中唯一。".to_string());
            }
            if !is_component_identifier(&instance.component_id) {
                return Err("页面图形引用的组件 ID 无效。".to_string());
            }
            if !instance.x.is_finite()
                || !instance.y.is_finite()
                || !instance.width.is_finite()
                || !instance.height.is_finite()
                || !(0.0..=100.0).contains(&instance.x)
                || !(0.0..=100.0).contains(&instance.y)
                || !(1.0..=100.0).contains(&instance.width)
                || !(1.0..=100.0).contains(&instance.height)
                || instance.x + instance.width > 100.0
                || instance.y + instance.height > 100.0
            {
                return Err("页面形状组合的位置或尺寸超出有效范围。".to_string());
            }
            if !(-1000..=1000).contains(&instance.z_index) {
                return Err("页面形状组合图层顺序超出有效范围。".to_string());
            }
            if instance.text_bindings.len() > 24 {
                return Err("每个形状组合的文字绑定不能超过 24 个。".to_string());
            }
            let mut shape_ids = HashSet::new();
            for binding in instance.text_bindings {
                if !is_component_identifier(&binding.shape_id)
                    || !shape_ids.insert(binding.shape_id)
                {
                    return Err("文字绑定的形状 ID 无效或重复。".to_string());
                }
                if binding.text.chars().count() > 500 {
                    return Err("形状绑定文字不能超过 500 个字符。".to_string());
                }
            }
        }
    }
    Ok(())
}

fn validate_motion_document(source: &str) -> Result<(), String> {
    let document: MotionDocument =
        serde_yaml::from_str(source).map_err(|error| format!("动效 YAML 无效：{error}"))?;
    if document.schema_version != 1 && document.schema_version != 2 {
        return Err("不支持动效文档格式版本。".to_string());
    }
    if document.slides.len() > 500 {
        return Err("动效文档不能包含超过 500 张幻灯片。".to_string());
    }
    if document.content_positions.len() > 500 {
        return Err("动效位置文档不能包含超过 500 张幻灯片。".to_string());
    }
    for slide_id in document.slides.keys().chain(document.content_positions.keys()) {
        if !is_graphic_identifier(slide_id, 128) {
            return Err("动效文档包含无效的幻灯片 ID。".to_string());
        }
    }
    Ok(())
}

fn write_atomic_text(path: &Path, contents: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "项目文件路径无效。".to_string())?;
    let permissions = fs::metadata(path)
        .map(|metadata| metadata.permissions())
        .ok();
    let mut temporary =
        NamedTempFile::new_in(parent).map_err(|error| format!("无法准备项目文件：{error}"))?;
    if let Some(permissions) = permissions {
        temporary
            .as_file()
            .set_permissions(permissions)
            .map_err(|error| format!("无法保留项目文件权限：{error}"))?;
    }
    temporary
        .write_all(contents.as_bytes())
        .map_err(|error| format!("无法写入项目文件：{error}"))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| format!("无法同步项目文件：{error}"))?;
    temporary
        .persist(path)
        .map_err(|error| format!("无法保存项目文件：{}", error.error))?;
    Ok(())
}

fn validate_asset_filename(filename: &str) -> Result<&'static str, String> {
    let (stem, extension) = filename
        .rsplit_once('.')
        .ok_or_else(|| "仅支持 PNG、JPEG 或 WebP 图片。".to_string())?;
    let mime_type = match extension.to_ascii_lowercase().as_str() {
        "png" if !stem.is_empty() => "image/png",
        "jpg" | "jpeg" if !stem.is_empty() => "image/jpeg",
        "webp" if !stem.is_empty() => "image/webp",
        _ => return Err("仅支持 PNG、JPEG 或 WebP 图片。".to_string()),
    };
    if !filename
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || matches!(character, '_' | '-' | '.'))
    {
        return Err("图片文件名无效。".to_string());
    }
    Ok(mime_type)
}

fn validate_image_bytes(bytes: &[u8], mime_type: &str) -> Result<(), String> {
    let valid = match mime_type {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "image/webp" => bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP",
        _ => false,
    };
    if !valid {
        return Err("图片内容与文件扩展名不匹配，或图片数据无效。".to_string());
    }
    Ok(())
}

fn theme_asset_paths(theme: &str) -> Result<Vec<String>, String> {
    let value: serde_yaml::Value =
        serde_yaml::from_str(theme).map_err(|error| format!("主题 YAML 无效：{error}"))?;
    let mut paths = Vec::new();
    if let Some(layouts) = value.get("layouts") {
        let layouts = layouts
            .as_mapping()
            .ok_or_else(|| "主题布局配置必须是 YAML 对象。".to_string())?;
        for layout in layouts.values() {
            let Some(elements) = layout.get("elements") else {
                continue;
            };
            let elements = elements
                .as_sequence()
                .ok_or_else(|| "布局组件必须是数组。".to_string())?;
            for element in elements {
                if let Some(asset_value) = element.get("backgroundImage") {
                    let path = asset_value
                        .as_str()
                        .ok_or_else(|| "布局背景图片路径无效。".to_string())?;
                    let filename = path.strip_prefix("assets/").unwrap_or_default();
                    validate_asset_filename(filename)?;
                    paths.push(path.to_string());
                }
            }
        }
    }
    for (section, key) in [("brand", "logo"), ("cover", "backgroundImage")] {
        if let Some(section_value) = value.get(section) {
            let section_value = section_value
                .as_mapping()
                .ok_or_else(|| format!("主题“{section}”配置必须是 YAML 对象。"))?;
            if let Some(asset_value) = section_value.get(serde_yaml::Value::String(key.to_string()))
            {
                let path = asset_value
                    .as_str()
                    .ok_or_else(|| format!("主题图片路径“{key}”无效。"))?;
                let filename = path.strip_prefix("assets/").unwrap_or_default();
                validate_asset_filename(filename)?;
                paths.push(path.to_string());
            }
        }
    }
    Ok(paths)
}

fn read_project_assets(root: &Path, theme: &str) -> Result<HashMap<String, String>, String> {
    let mut assets = HashMap::new();
    for path in theme_asset_paths(theme)? {
        let resolved = resolve_existing_project_file(root, &path)?;
        let mime_type = validate_asset_filename(
            resolved
                .file_name()
                .and_then(|name| name.to_str())
                .ok_or_else(|| format!("项目图片路径“{path}”无效。"))?,
        )?;
        let bytes =
            fs::read(&resolved).map_err(|error| format!("无法读取项目图片“{path}”：{error}"))?;
        if bytes.len() > 10 * 1024 * 1024 {
            return Err(format!("项目图片“{path}”超过 10 MB。"));
        }
        validate_image_bytes(&bytes, mime_type)
            .map_err(|error| format!("项目图片“{path}”无效：{error}"))?;
        assets.insert(
            path,
            format!("data:{mime_type};base64,{}", BASE64.encode(bytes)),
        );
    }
    Ok(assets)
}

fn read_project_themes(root: &Path) -> Result<Vec<ProjectThemeEntry>, String> {
    let directory = root.join("themes");
    let mut themes = Vec::new();
    for entry in fs::read_dir(&directory).map_err(|error| format!("无法读取主题目录：{error}"))?
    {
        let entry = entry.map_err(|error| format!("无法读取主题目录项目：{error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("无法检查主题文件：{error}"))?;
        if !file_type.is_file()
            || entry
                .path()
                .extension()
                .and_then(|extension| extension.to_str())
                != Some("yaml")
        {
            continue;
        }
        let filename = entry.file_name();
        let filename = filename.to_string_lossy();
        let path = format!("themes/{filename}");
        let theme_path = resolve_existing_project_file(root, &path)?;
        let theme_text = fs::read_to_string(theme_path)
            .map_err(|error| format!("无法读取主题文件“{path}”：{error}"))?;
        validate_theme_yaml(&theme_text)?;
        let value: serde_yaml::Value = serde_yaml::from_str(&theme_text)
            .map_err(|error| format!("主题文件“{path}”无效：{error}"))?;
        let name = value
            .get("name")
            .and_then(serde_yaml::Value::as_str)
            .ok_or_else(|| format!("主题文件“{path}”缺少有效名称。"))?;
        themes.push(ProjectThemeEntry {
            path,
            name: name.to_string(),
            content: theme_text,
        });
    }
    themes.sort_by(|first, second| first.name.cmp(&second.name));
    Ok(themes)
}

fn load_project(root: PathBuf) -> Result<(OpenProject, ProjectSnapshot), String> {
    let root = fs::canonicalize(root).map_err(|error| format!("无法打开项目目录：{error}"))?;
    if !root.is_dir() {
        return Err("所选路径不是项目目录。".to_string());
    }

    let manifest_path = resolve_existing_project_file(&root, "project.yaml")?;
    let manifest_text = fs::read_to_string(manifest_path)
        .map_err(|error| format!("无法读取 project.yaml：{error}"))?;
    let manifest: ProjectManifest = serde_yaml::from_str(&manifest_text)
        .map_err(|error| format!("project.yaml 格式无效：{error}"))?;
    validate_manifest(&manifest)?;

    resolve_existing_project_file(&root, &manifest.default_theme)?;
    let document_path = resolve_existing_project_file(&root, &manifest.main_document)?;
    let content =
        fs::read_to_string(document_path).map_err(|error| format!("无法读取主文档：{error}"))?;
    let theme_path = resolve_existing_project_file(&root, &manifest.default_theme)?;
    let theme =
        fs::read_to_string(theme_path).map_err(|error| format!("无法读取主题文件：{error}"))?;
    let shape_graphics_path = root.join("graphics.yaml");
    let shape_graphics = match fs::symlink_metadata(&shape_graphics_path) {
        Ok(metadata) if metadata.file_type().is_file() => {
            let path = resolve_existing_project_file(&root, "graphics.yaml")?;
            fs::read_to_string(path).map_err(|error| format!("无法读取页面图形文件：{error}"))?
        }
        Ok(_) => return Err("页面图形路径不是普通文件。".to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            DEFAULT_SHAPE_GRAPHICS.to_string()
        }
        Err(error) => return Err(format!("无法检查页面图形文件：{error}")),
    };
    validate_shape_graphics_document(&shape_graphics)?;
    let motion_document_path = root.join("motion.yaml");
    let motion_document = match fs::symlink_metadata(&motion_document_path) {
        Ok(metadata) if metadata.file_type().is_file() => {
            let path = resolve_existing_project_file(&root, "motion.yaml")?;
            fs::read_to_string(path).map_err(|error| format!("无法读取动效文件：{error}"))?
        }
        Ok(_) => return Err("动效路径不是普通文件。".to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            DEFAULT_MOTION_DOCUMENT.to_string()
        }
        Err(error) => return Err(format!("无法检查动效文件：{error}")),
    };
    validate_motion_document(&motion_document)?;
    let assets = read_project_assets(&root, &theme)?;
    let themes = read_project_themes(&root)?;
    let snapshot = ProjectSnapshot {
        path: root.to_string_lossy().into_owned(),
        manifest: manifest.clone(),
        content: content.clone(),
        theme: theme.clone(),
        shape_graphics: shape_graphics.clone(),
        motion_document: motion_document.clone(),
        assets,
        themes,
    };
    Ok((
        OpenProject {
            root,
            manifest,
            saved_content: content,
            saved_theme: theme,
            saved_shape_graphics: shape_graphics,
            saved_motion_document: motion_document,
            saved_manifest: manifest_text,
        },
        snapshot,
    ))
}

fn write_new_project(root: &Path, name: &str) -> Result<(), String> {
    let staging = root.join(format!(".markdeck-init-{}", Uuid::new_v4()));
    fs::create_dir(&staging).map_err(|error| format!("无法准备新项目：{error}"))?;

    let result = (|| {
        fs::create_dir_all(staging.join("themes"))
            .map_err(|error| format!("无法创建主题目录：{error}"))?;
        fs::create_dir_all(staging.join("layouts"))
            .map_err(|error| format!("无法创建布局目录：{error}"))?;
        fs::create_dir_all(staging.join("assets"))
            .map_err(|error| format!("无法创建素材目录：{error}"))?;
        fs::create_dir_all(staging.join("components"))
            .map_err(|error| format!("无法创建组件目录：{error}"))?;
        fs::create_dir_all(staging.join("exports"))
            .map_err(|error| format!("无法创建导出目录：{error}"))?;

        let manifest = ProjectManifest {
            schema_version: 1,
            id: Uuid::new_v4().to_string(),
            name: name.to_string(),
            main_document: "lesson.md".to_string(),
            default_theme: "themes/classroom.yaml".to_string(),
        };
        let manifest_text = serde_yaml::to_string(&manifest)
            .map_err(|error| format!("无法生成项目清单：{error}"))?;
        fs::write(staging.join("project.yaml"), manifest_text)
            .map_err(|error| format!("无法写入项目清单：{error}"))?;
        fs::write(staging.join("lesson.md"), DEFAULT_DOCUMENT)
            .map_err(|error| format!("无法创建默认 Markdown 文档：{error}"))?;
        fs::write(staging.join("graphics.yaml"), DEFAULT_SHAPE_GRAPHICS)
            .map_err(|error| format!("无法创建页面图形文件：{error}"))?;
        fs::write(staging.join("motion.yaml"), DEFAULT_MOTION_DOCUMENT)
            .map_err(|error| format!("无法创建动效文件：{error}"))?;
        fs::write(staging.join("themes/classroom.yaml"), DEFAULT_THEME)
            .map_err(|error| format!("无法创建默认主题：{error}"))?;
        fs::write(staging.join("layouts/cover.yaml"), DEFAULT_LAYOUT)
            .map_err(|error| format!("无法创建默认布局：{error}"))?;
        fs::write(
            staging.join("layouts/content.yaml"),
            "schemaVersion: 1\nname: content\n",
        )
        .map_err(|error| format!("无法创建默认布局：{error}"))?;

        let destination = root.join(name);
        match fs::symlink_metadata(&destination) {
            Ok(_) => return Err(format!("目标目录“{name}”已存在，请使用其他项目名称。")),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("无法检查目标目录“{name}”：{error}")),
        }
        fs::rename(&staging, &destination)
            .map_err(|error| format!("无法完成项目创建；请检查目标目录是否已存在：{error}"))?;
        Ok(())
    })();

    if let Err(operation_error) = &result {
        if staging.exists() {
            let cleanup = fs::remove_dir_all(&staging);
            if let Err(cleanup_error) = cleanup {
                return Err(format!(
                    "{operation_error} 同时无法清理临时项目目录：{cleanup_error}"
                ));
            }
        }
    }
    result
}

#[tauri::command]
async fn create_project(
    app: tauri::AppHandle,
    runtime: State<'_, ProjectRuntime>,
    name: String,
) -> Result<Option<ProjectSnapshot>, String> {
    validate_project_name(&name)?;
    let name = name.trim().to_string();
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("选择新项目的保存位置")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let parent = selected
        .into_path()
        .map_err(|error| format!("无法访问所选目录：{error}"))?;
    let parent = fs::canonicalize(parent).map_err(|error| format!("无法访问所选目录：{error}"))?;
    if !parent.is_dir() {
        return Err("所选路径不是目录。".to_string());
    }

    write_new_project(&parent, &name)?;
    let (project, snapshot) = load_project(parent.join(&name))?;
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    *current = Some(project);
    Ok(Some(snapshot))
}

#[tauri::command]
async fn open_project(
    app: tauri::AppHandle,
    runtime: State<'_, ProjectRuntime>,
) -> Result<Option<ProjectSnapshot>, String> {
    let Some(selected) = app
        .dialog()
        .file()
        .set_title("打开 MarkDeck 项目文件夹")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let root = selected
        .into_path()
        .map_err(|error| format!("无法访问所选目录：{error}"))?;
    let (project, snapshot) = load_project(root)?;
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    *current = Some(project);
    Ok(Some(snapshot))
}

#[tauri::command]
fn open_recent_project(
    runtime: State<'_, ProjectRuntime>,
    path: String,
) -> Result<ProjectSnapshot, String> {
    let (project, snapshot) = load_project(PathBuf::from(path))?;
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    *current = Some(project);
    Ok(snapshot)
}

#[tauri::command]
fn activate_project_theme(
    runtime: State<'_, ProjectRuntime>,
    path: String,
) -> Result<ProjectSnapshot, String> {
    validate_relative_path(&path, false)?;
    if !path.starts_with("themes/") || !path.ends_with(".yaml") {
        return Err("主题路径无效。".to_string());
    }
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let manifest_path = resolve_existing_project_file(&project.root, "project.yaml")?;
    let manifest_on_disk =
        fs::read_to_string(&manifest_path).map_err(|error| format!("无法检查项目清单：{error}"))?;
    if manifest_on_disk != project.saved_manifest {
        return Err("项目清单已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }
    let theme_path = resolve_existing_project_file(&project.root, &path)?;
    let theme =
        fs::read_to_string(theme_path).map_err(|error| format!("无法读取主题文件：{error}"))?;
    validate_theme_yaml(&theme)?;
    read_project_assets(&project.root, &theme)?;
    let mut manifest = project.manifest.clone();
    manifest.default_theme = path;
    let manifest_text =
        serde_yaml::to_string(&manifest).map_err(|error| format!("无法生成项目清单：{error}"))?;
    write_atomic_text(&manifest_path, &manifest_text)?;
    let (updated, snapshot) = load_project(project.root.clone())?;
    *project = updated;
    Ok(snapshot)
}

#[tauri::command]
fn create_project_theme(
    runtime: State<'_, ProjectRuntime>,
    name: String,
    theme: String,
) -> Result<ProjectSnapshot, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return Err("主题名称不能为空且不能超过 64 个字符。".to_string());
    }
    validate_theme_yaml(&theme)?;
    let value: serde_yaml::Value =
        serde_yaml::from_str(&theme).map_err(|error| format!("主题 YAML 无效：{error}"))?;
    if value.get("name").and_then(serde_yaml::Value::as_str) != Some(name) {
        return Err("主题名称与主题配置不一致。".to_string());
    }
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    read_project_assets(&project.root, &theme)?;
    if read_project_themes(&project.root)?
        .iter()
        .any(|existing| existing.name == name)
    {
        return Err("已有同名主题，请使用其他名称。".to_string());
    }
    let manifest_path = resolve_existing_project_file(&project.root, "project.yaml")?;
    let manifest_on_disk =
        fs::read_to_string(&manifest_path).map_err(|error| format!("无法检查项目清单：{error}"))?;
    if manifest_on_disk != project.saved_manifest {
        return Err("项目清单已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }
    let themes_directory = fs::canonicalize(project.root.join("themes"))
        .map_err(|error| format!("无法访问项目主题目录：{error}"))?;
    if !themes_directory.starts_with(&project.root) || !themes_directory.is_dir() {
        return Err("项目主题目录不在项目目录中。".to_string());
    }
    let filename = format!("theme-{}.yaml", Uuid::new_v4());
    let path = format!("themes/{filename}");
    let theme_path = themes_directory.join(filename);
    let mut theme_file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&theme_path)
        .map_err(|error| format!("无法创建新主题文件：{error}"))?;
    let write_result = theme_file
        .write_all(theme.as_bytes())
        .and_then(|()| theme_file.sync_all());
    if let Err(error) = write_result {
        return match fs::remove_file(&theme_path) {
            Ok(()) => Err(format!("无法保存新主题文件：{error}")),
            Err(cleanup_error) => Err(format!(
                "无法保存新主题文件：{error}；同时无法清理临时主题文件：{cleanup_error}"
            )),
        };
    }

    let mut manifest = project.manifest.clone();
    manifest.default_theme = path;
    let manifest_text =
        serde_yaml::to_string(&manifest).map_err(|error| format!("无法生成项目清单：{error}"))?;
    if let Err(error) = write_atomic_text(&manifest_path, &manifest_text) {
        return match fs::remove_file(&theme_path) {
            Ok(()) => Err(error),
            Err(cleanup_error) => Err(format!("{error}；同时无法清理新主题文件：{cleanup_error}")),
        };
    }
    let (updated, snapshot) = load_project(project.root.clone())?;
    *project = updated;
    Ok(snapshot)
}

#[tauri::command]
fn delete_project_theme(
    runtime: State<'_, ProjectRuntime>,
    path: String,
) -> Result<ProjectSnapshot, String> {
    let path = path.trim();
    validate_relative_path(path, false)?;
    if !path.starts_with("themes/") || !path.to_lowercase().ends_with(".yaml") {
        return Err("主题路径无效。".to_string());
    }
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    if path == project.manifest.default_theme {
        return Err("不能删除当前激活的主题。请先切换到其他主题。".to_string());
    }
    let theme_path = resolve_existing_project_file(&project.root, path)?;
    fs::remove_file(&theme_path).map_err(|error| format!("无法删除主题文件：{error}"))?;
    let (updated, snapshot) = load_project(project.root.clone())?;
    *project = updated;
    Ok(snapshot)
}

#[tauri::command]
fn duplicate_project_theme(
    runtime: State<'_, ProjectRuntime>,
    path: String,
) -> Result<ProjectSnapshot, String> {
    let path = path.trim();
    validate_relative_path(path, false)?;
    if !path.starts_with("themes/") || !path.to_lowercase().ends_with(".yaml") {
        return Err("主题路径无效。".to_string());
    }
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let source_theme_path = resolve_existing_project_file(&project.root, path)?;
    let source_theme_text = fs::read_to_string(&source_theme_path)
        .map_err(|error| format!("无法读取源主题文件：{error}"))?;
    validate_theme_yaml(&source_theme_text)?;
    let value: serde_yaml::Value = serde_yaml::from_str(&source_theme_text)
        .map_err(|error| format!("主题 YAML 无效：{error}"))?;
    let old_name = value
        .get("name")
        .and_then(serde_yaml::Value::as_str)
        .unwrap_or("theme");
    let base_name = if old_name.ends_with("-copy") {
        &old_name[..old_name.len() - 5]
    } else {
        old_name
    };
    let existing_themes = read_project_themes(&project.root)?;
    let mut final_name = format!("{}-copy", base_name);
    let mut counter = 1;
    while existing_themes.iter().any(|t| t.name == final_name) || final_name == old_name {
        final_name = format!("{}-copy-{}", base_name, counter);
        counter += 1;
    }
    let mut copied_value = value.clone();
    *copied_value
        .get_mut("name")
        .ok_or_else(|| "主题配置中无法找到 name 字段。".to_string())? =
        serde_yaml::Value::String(final_name);
    let new_theme_text =
        serde_yaml::to_string(&copied_value).map_err(|error| format!("无法生成新主题：{error}"))?;
    let filename = format!("theme-{}.yaml", uuid::Uuid::new_v4());
    let themes_directory = fs::canonicalize(project.root.join("themes"))
        .map_err(|error| format!("无法访问项目主题目录：{error}"))?;
    if !themes_directory.starts_with(&project.root) || !themes_directory.is_dir() {
        return Err("项目主题目录不在项目目录中。".to_string());
    }
    let new_theme_path = themes_directory.join(&filename);
    let mut theme_file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&new_theme_path)
        .map_err(|error| format!("无法创建新主题文件：{error}"))?;
    let write_result = theme_file
        .write_all(new_theme_text.as_bytes())
        .and_then(|()| theme_file.sync_all());
    if let Err(error) = write_result {
        return match fs::remove_file(&new_theme_path) {
            Ok(()) => Err(format!("无法保存新主题文件：{error}")),
            Err(cleanup_error) => Err(format!(
                "无法保存新主题文件：{error}；同时无法清理临时主题文件：{cleanup_error}"
            )),
        };
    }
    let (updated, snapshot) = load_project(project.root.clone())?;
    *project = updated;
    Ok(snapshot)
}

#[tauri::command]
fn rename_project_theme(
    runtime: State<'_, ProjectRuntime>,
    path: String,
    new_name: String,
) -> Result<ProjectSnapshot, String> {
    let path = path.trim();
    let new_name = new_name.trim();
    validate_relative_path(path, false)?;
    if !path.starts_with("themes/") || !path.to_lowercase().ends_with(".yaml") {
        return Err("主题路径无效。".to_string());
    }
    if new_name.is_empty() || new_name.chars().count() > 64 {
        return Err("主题名称不能为空且不能超过 64 个字符。".to_string());
    }
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let theme_path = resolve_existing_project_file(&project.root, path)?;
    let theme_text =
        fs::read_to_string(&theme_path).map_err(|error| format!("无法读取主题文件：{error}"))?;
    validate_theme_yaml(&theme_text)?;
    let value: serde_yaml::Value =
        serde_yaml::from_str(&theme_text).map_err(|error| format!("主题 YAML 无效：{error}"))?;
    let old_name = value
        .get("name")
        .and_then(serde_yaml::Value::as_str)
        .unwrap_or("theme");
    if old_name == new_name {
        return Err("新名称与当前名称相同。".to_string());
    }
    if read_project_themes(&project.root)?
        .iter()
        .any(|theme| theme.path != path && theme.name == new_name)
    {
        return Err("已有同名主题，请使用其他名称。".to_string());
    }
    let mut renamed_value = value;
    *renamed_value
        .get_mut("name")
        .ok_or_else(|| "主题配置中无法找到 name 字段。".to_string())? =
        serde_yaml::Value::String(new_name.to_string());
    let new_theme_text =
        serde_yaml::to_string(&renamed_value).map_err(|error| format!("无法生成主题：{error}"))?;
    if let Err(error) = write_atomic_text(&theme_path, &new_theme_text) {
        return Err(error);
    }
    let (updated, snapshot) = load_project(project.root.clone())?;
    *project = updated;
    Ok(snapshot)
}

#[tauri::command]
fn save_project_document(
    runtime: State<'_, ProjectRuntime>,
    content: String,
) -> Result<(), String> {
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let document_path =
        resolve_existing_project_file(&project.root, &project.manifest.main_document)?;
    let disk_content = fs::read_to_string(&document_path)
        .map_err(|error| format!("无法检查磁盘上的 Markdown 文档：{error}"))?;
    if disk_content != project.saved_content {
        return Err("Markdown 文档已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }

    let parent = document_path
        .parent()
        .ok_or_else(|| "主文档路径无效。".to_string())?;
    let permissions = fs::metadata(&document_path)
        .map_err(|error| format!("无法读取 Markdown 文档权限：{error}"))?
        .permissions();
    let mut temporary =
        NamedTempFile::new_in(parent).map_err(|error| format!("无法准备保存文件：{error}"))?;
    temporary
        .as_file()
        .set_permissions(permissions)
        .map_err(|error| format!("无法保留 Markdown 文档权限：{error}"))?;
    temporary
        .write_all(content.as_bytes())
        .map_err(|error| format!("无法写入 Markdown 文档：{error}"))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| format!("无法同步 Markdown 文档：{error}"))?;
    let latest_content = fs::read_to_string(&document_path)
        .map_err(|error| format!("无法再次检查磁盘上的 Markdown 文档：{error}"))?;
    if latest_content != project.saved_content {
        return Err("Markdown 文档已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }
    temporary
        .persist(&document_path)
        .map_err(|error| format!("无法保存 Markdown 文档：{}", error.error))?;
    project.saved_content = content;
    Ok(())
}

fn validate_theme_yaml(source: &str) -> Result<(), String> {
    let value: serde_yaml::Value =
        serde_yaml::from_str(source).map_err(|error| format!("主题 YAML 无效：{error}"))?;
    let object = value
        .as_mapping()
        .ok_or_else(|| "主题配置必须是 YAML 对象。".to_string())?;
    let get = |key: &str| object.get(serde_yaml::Value::String(key.to_string()));
    if get("schemaVersion").and_then(serde_yaml::Value::as_u64) != Some(1) {
        return Err("不支持的主题格式版本。".to_string());
    }
    let name = get("name")
        .and_then(serde_yaml::Value::as_str)
        .ok_or_else(|| "主题名称无效。".to_string())?;
    if name.trim().is_empty() || name.chars().count() > 64 {
        return Err("主题名称不能为空且不能超过 64 个字符。".to_string());
    }
    theme_asset_paths(source)?;
    if let Some(layouts) = get("layouts") {
        let layouts = layouts
            .as_mapping()
            .ok_or_else(|| "主题布局配置必须是 YAML 对象。".to_string())?;
        let bindings = [
            "literal",
            "presentation.title",
            "presentation.subtitle",
            "presentation.author",
            "presentation.department",
            "slide.title",
            "slide.heading1",
            "slide.heading2",
            "slide.heading3",
            "slide.body",
            "toc.items",
        ];
        for (layout_key, layout) in layouts {
            let layout = layout
                .as_mapping()
                .ok_or_else(|| "布局配置必须是 YAML 对象。".to_string())?;
            let field = |key: &str| layout.get(serde_yaml::Value::String(key.to_string()));
            let layout_id = field("id")
                .and_then(serde_yaml::Value::as_str)
                .ok_or_else(|| "布局 ID 无效。".to_string())?;
            if layout_key.as_str() != Some(layout_id) {
                return Err("布局 ID 必须与主题中的布局键一致。".to_string());
            }
            let layout_name = field("name")
                .and_then(serde_yaml::Value::as_str)
                .ok_or_else(|| "布局名称无效。".to_string())?;
            if layout_name.is_empty() || layout_name.chars().count() > 64 {
                return Err("布局名称不能为空且不能超过 64 个字符。".to_string());
            }
            let page_type = field("pageType")
                .and_then(serde_yaml::Value::as_str)
                .ok_or_else(|| "布局页面类型无效。".to_string())?;
            if !["cover", "toc", "title", "content", "custom"].contains(&page_type) {
                return Err("布局页面类型不受支持。".to_string());
            }
            let elements = field("elements")
                .and_then(serde_yaml::Value::as_sequence)
                .ok_or_else(|| "布局组件必须是数组。".to_string())?;
            if elements.len() > 50 {
                return Err("每个布局最多包含 50 个组件。".to_string());
            }
            let mut element_ids = Vec::new();
            for element in elements {
                let element = element
                    .as_mapping()
                    .ok_or_else(|| "布局组件必须是 YAML 对象。".to_string())?;
                let element_field =
                    |key: &str| element.get(serde_yaml::Value::String(key.to_string()));
                let element_type = element_field("type")
                    .and_then(serde_yaml::Value::as_str)
                    .unwrap_or("shape");
                let (is_line, is_progress) = match element_type {
                    "shape" => (false, false),
                    "line" => (true, false),
                    "chapterProgress" => (false, true),
                    _ => return Err("布局组件类型不受支持。".to_string()),
                };
                let is_shape = !is_line && !is_progress;
                let binding = if !is_shape {
                    None
                } else {
                    let binding = element_field("binding")
                        .and_then(serde_yaml::Value::as_str)
                        .ok_or_else(|| "布局组件内容绑定无效。".to_string())?;
                    if !bindings.contains(&binding) {
                        return Err("布局组件内容绑定不受支持。".to_string());
                    }
                    Some(binding)
                };
                if let Some(value) = element_field("componentIds") {
                    let component_ids = value
                        .as_sequence()
                        .ok_or_else(|| "布局组件引用必须是数组。".to_string())?;
                    if component_ids.len() > 20 {
                        return Err("正文区域最多引用 20 个可复用组件。".to_string());
                    }
                    let mut unique_component_ids = Vec::new();
                    for component_id in component_ids {
                        let component_id = component_id
                            .as_str()
                            .ok_or_else(|| "可复用组件 ID 无效。".to_string())?;
                        if component_id.is_empty()
                            || component_id.len() > 80
                            || !component_id.chars().all(|character| {
                                character.is_ascii_alphanumeric() || matches!(character, '_' | '-')
                            })
                        {
                            return Err("可复用组件 ID 无效。".to_string());
                        }
                        if unique_component_ids.contains(&component_id) {
                            return Err("正文区域不能重复引用同一可复用组件。".to_string());
                        }
                        unique_component_ids.push(component_id);
                    }
                    if !component_ids.is_empty() && binding != Some("slide.body") {
                        return Err("可复用组件只能应用于正文内容区域。".to_string());
                    }
                }
                if element_field("locked").is_some_and(|value| value.as_bool().is_none()) {
                    return Err("布局组件锁定状态无效。".to_string());
                }
                if is_line {
                    let direction = match element_field("lineDirection") {
                        Some(value) => {
                            value.as_str().ok_or_else(|| "线段方向无效。".to_string())?
                        }
                        None => "horizontal",
                    };
                    if !["horizontal", "vertical", "falling", "rising"].contains(&direction) {
                        return Err("线段方向不受支持。".to_string());
                    }
                    if element_field("lineReversed").is_some_and(|value| value.as_bool().is_none())
                    {
                        return Err("线段端点方向无效。".to_string());
                    }
                }
                for key in ["id", "name"] {
                    let value = element_field(key)
                        .and_then(serde_yaml::Value::as_str)
                        .ok_or_else(|| format!("布局组件“{key}”无效。"))?;
                    if value.is_empty()
                        || value.chars().count() > 64
                        || (key == "id"
                            && !value.chars().all(|character| {
                                character.is_ascii_alphanumeric() || matches!(character, '_' | '-')
                            }))
                    {
                        return Err(format!("布局组件“{key}”无效。"));
                    }
                    if key == "id" {
                        if element_ids.contains(&value) {
                            return Err("同一布局中的组件 ID 不能重复。".to_string());
                        }
                        element_ids.push(value);
                    }
                }
                for key in ["x", "y", "width", "height"] {
                    let value = element_field(key)
                        .and_then(serde_yaml::Value::as_f64)
                        .ok_or_else(|| format!("布局组件“{key}”必须是数字。"))?;
                    let min = if key == "x" || key == "y" {
                        0.0
                    } else if is_line {
                        0.0
                    } else if is_progress && key == "height" {
                        0.1
                    } else {
                        1.0
                    };
                    if value < min || value > 100.0 {
                        return Err(format!("布局组件“{key}”必须在 {min} 到 100 之间。"));
                    }
                }
                let position = |key: &str| {
                    element_field(key)
                        .and_then(serde_yaml::Value::as_f64)
                        .ok_or_else(|| format!("布局组件“{key}”必须是数字。"))
                };
                if position("x")? + position("width")? > 100.0 {
                    return Err("布局组件不能超出画布右边界。".to_string());
                }
                if position("y")? + position("height")? > 100.0 {
                    return Err("布局组件不能超出画布下边界。".to_string());
                }
                if is_line && position("width")? == 0.0 && position("height")? == 0.0 {
                    return Err("线段长度必须大于 0。".to_string());
                }
                let color_fields: &[&str] = if is_progress {
                    &["completedColor", "remainingColor", "separatorColor"]
                } else if is_shape {
                    &["backgroundColor", "color"]
                } else {
                    &[]
                };
                for key in color_fields {
                    let color = element_field(key)
                        .and_then(serde_yaml::Value::as_str)
                        .ok_or_else(|| format!("布局组件“{key}”无效。"))?;
                    if color.len() != 7
                        || !color.starts_with('#')
                        || !color[1..]
                            .chars()
                            .all(|character| character.is_ascii_hexdigit())
                    {
                        return Err(format!("布局组件“{key}”必须是 6 位十六进制颜色。"));
                    }
                }
                if let Some(color) =
                    element_field("borderColor").and_then(serde_yaml::Value::as_str)
                    && (color.len() != 7
                        || !color.starts_with('#')
                        || !color[1..]
                            .chars()
                            .all(|character| character.is_ascii_hexdigit()))
                {
                    return Err("布局组件“borderColor”必须是 6 位十六进制颜色。".to_string());
                }
                let opacity_fields: &[&str] = if is_line {
                    &["borderOpacity"]
                } else if is_progress {
                    &["completedOpacity", "remainingOpacity", "separatorOpacity"]
                } else {
                    &["backgroundOpacity", "colorOpacity", "borderOpacity"]
                };
                for key in opacity_fields {
                    if let Some(value) = element_field(key) {
                        let opacity = value
                            .as_f64()
                            .ok_or_else(|| format!("布局组件“{key}”透明度必须是数字。"))?;
                        if !(0.0..=100.0).contains(&opacity) {
                            return Err(format!("布局组件“{key}”透明度必须在 0 到 100 之间。"));
                        }
                    }
                }
                if is_line {
                    if let Some(value) = element_field("borderWidth") {
                        let width = value
                            .as_f64()
                            .ok_or_else(|| "线段粗细必须是数字。".to_string())?;
                        if !(0.1..=10.0).contains(&width) {
                            return Err("线段粗细必须在 0.1 到 10 之间。".to_string());
                        }
                    }
                }
                if is_progress {
                    if element_field("showSeparators")
                        .is_some_and(|value| value.as_bool().is_none())
                    {
                        return Err("章节进度条隔断状态无效。".to_string());
                    }
                    if let Some(value) = element_field("separatorWidth") {
                        let width = value
                            .as_f64()
                            .ok_or_else(|| "章节进度条隔断宽度必须是数字。".to_string())?;
                        if !(0.0..=24.0).contains(&width) {
                            return Err("章节进度条隔断宽度必须在 0 到 24 之间。".to_string());
                        }
                    }
                }
                if let Some(value) = element_field("backgroundFit") {
                    let fit = value
                        .as_str()
                        .ok_or_else(|| "布局组件背景图片填充方式无效。".to_string())?;
                    if ![
                        "cover",
                        "contain",
                        "horizontal",
                        "vertical",
                        "stretch",
                        "original",
                        "custom",
                    ]
                    .contains(&fit)
                    {
                        return Err("布局组件背景图片填充方式不受支持。".to_string());
                    }
                }
                for (key, min, max) in [
                    ("backgroundPositionX", 0.0, 100.0),
                    ("backgroundPositionY", 0.0, 100.0),
                    ("backgroundScale", 10.0, 500.0),
                ] {
                    if let Some(value) = element_field(key) {
                        let number = value
                            .as_f64()
                            .ok_or_else(|| format!("布局组件“{key}”必须是数字。"))?;
                        if !(min..=max).contains(&number) {
                            return Err(format!("布局组件“{key}”必须在 {min} 到 {max} 之间。"));
                        }
                    }
                }
                if is_shape {
                    if let Some(value) = element_field("fontSize") {
                        if !(value.is_null() && binding == Some("slide.body")) {
                            let font_size = value
                                .as_f64()
                                .ok_or_else(|| "布局组件字号必须是数字。".to_string())?;
                            if !(8.0..=96.0).contains(&font_size) {
                                return Err("布局组件字号必须在 8 到 96 之间。".to_string());
                            }
                        }
                    } else if binding != Some("slide.body") {
                        return Err("布局组件字号必须是数字。".to_string());
                    }
                    let align = element_field("align")
                        .and_then(serde_yaml::Value::as_str)
                        .ok_or_else(|| "布局组件对齐方式无效。".to_string())?;
                    if !["left", "center", "right", "justify"].contains(&align) {
                        return Err("布局组件对齐方式不受支持。".to_string());
                    }
                    let weight = element_field("fontWeight")
                        .and_then(serde_yaml::Value::as_str)
                        .ok_or_else(|| "布局组件字重无效。".to_string())?;
                    if !["normal", "medium", "bold"].contains(&weight) {
                        return Err("布局组件字重不受支持。".to_string());
                    }
                }
                if let Some(text) = element_field("text") {
                    let text = text
                        .as_str()
                        .ok_or_else(|| "布局组件文字必须是字符串。".to_string())?;
                    if text.chars().count() > 500 {
                        return Err("布局组件文字不能超过 500 个字符。".to_string());
                    }
                }
            }
        }
    }
    if let Some(defaults) = get("layoutDefaults") {
        let defaults = defaults
            .as_mapping()
            .ok_or_else(|| "默认布局配置必须是 YAML 对象。".to_string())?;
        let layouts = get("layouts")
            .and_then(serde_yaml::Value::as_mapping)
            .ok_or_else(|| "主题布局配置缺失。".to_string())?;
        for page_type in ["cover", "toc", "title", "content"] {
            if let Some(default_value) =
                defaults.get(serde_yaml::Value::String(page_type.to_string()))
            {
                let layout_id = default_value
                    .as_str()
                    .ok_or_else(|| format!("{page_type} 默认布局引用无效。"))?;
                let layout = layouts
                    .get(serde_yaml::Value::String(layout_id.to_string()))
                    .and_then(serde_yaml::Value::as_mapping)
                    .ok_or_else(|| format!("{page_type} 默认布局“{layout_id}”不存在。"))?;
                if layout
                    .get(serde_yaml::Value::String("pageType".to_string()))
                    .and_then(serde_yaml::Value::as_str)
                    != Some(page_type)
                {
                    return Err(format!("{page_type} 默认布局必须属于相同页面类型。"));
                }
            }
        }
    }
    if let Some(brand) = get("brand") {
        let brand = brand
            .as_mapping()
            .ok_or_else(|| "主题品牌配置必须是 YAML 对象。".to_string())?;
        for (key, max_length) in [
            ("universityName", 80),
            ("universityEnglish", 120),
            ("sloganZh", 120),
            ("sloganEn", 160),
        ] {
            if let Some(value) = brand.get(serde_yaml::Value::String(key.to_string())) {
                let text = value
                    .as_str()
                    .ok_or_else(|| format!("主题品牌字段“{key}”无效。"))?;
                if text.chars().count() > max_length {
                    return Err(format!("主题品牌字段“{key}”不能超过 {max_length} 个字符。"));
                }
            }
        }
    }
    if let Some(cover) = get("cover") {
        let cover = cover
            .as_mapping()
            .ok_or_else(|| "主题封面配置必须是 YAML 对象。".to_string())?;
        for key in ["overlayColor", "headerBackground", "footerBackground"] {
            if let Some(value) = cover.get(serde_yaml::Value::String(key.to_string())) {
                let color = value
                    .as_str()
                    .ok_or_else(|| format!("主题颜色“{key}”无效。"))?;
                if color.len() != 7
                    || !color.starts_with('#')
                    || !color[1..]
                        .chars()
                        .all(|character| character.is_ascii_hexdigit())
                {
                    return Err(format!("主题颜色“{key}”必须是 6 位十六进制颜色。"));
                }
            }
        }
        if let Some(value) = cover.get(serde_yaml::Value::String("overlayOpacity".to_string())) {
            let opacity = value
                .as_u64()
                .ok_or_else(|| "封面遮罩浓度必须是整数。".to_string())?;
            if opacity > 80 {
                return Err("封面遮罩浓度必须在 0 到 80 之间。".to_string());
            }
        }
    }
    let colors = get("colors")
        .and_then(serde_yaml::Value::as_mapping)
        .ok_or_else(|| "主题颜色配置缺失。".to_string())?;
    for key in [
        "background",
        "foreground",
        "accent",
        "surface",
        "muted",
        "border",
        "codeBackground",
    ] {
        let value = colors
            .get(serde_yaml::Value::String(key.to_string()))
            .and_then(serde_yaml::Value::as_str)
            .ok_or_else(|| format!("主题颜色“{key}”无效。"))?;
        if value.len() != 7
            || !value.starts_with('#')
            || !value[1..]
                .chars()
                .all(|character| character.is_ascii_hexdigit())
        {
            return Err(format!("主题颜色“{key}”必须是 6 位十六进制颜色。"));
        }
    }
    let typography = get("typography")
        .and_then(serde_yaml::Value::as_mapping)
        .ok_or_else(|| "主题字体配置缺失。".to_string())?;
    for key in ["headingFont", "bodyFont"] {
        let value = typography
            .get(serde_yaml::Value::String(key.to_string()))
            .and_then(serde_yaml::Value::as_str)
            .ok_or_else(|| format!("主题字体“{key}”无效。"))?;
        if value.is_empty()
            || value.len() > 100
            || !value
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || " _,-'\"".contains(character))
        {
            return Err(format!("主题字体“{key}”包含不支持的字符。"));
        }
    }
    if let Some(value) = get("contentPadding") {
        let padding = value
            .as_u64()
            .ok_or_else(|| "内容边距必须是整数。".to_string())?;
        if !(3..=12).contains(&padding) {
            return Err("内容边距必须在 3 到 12 之间。".to_string());
        }
    }
    Ok(())
}

#[tauri::command]
fn save_project_shape_graphics(
    runtime: State<'_, ProjectRuntime>,
    shape_graphics: String,
) -> Result<(), String> {
    validate_shape_graphics_document(&shape_graphics)?;

    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let path = project.root.join("graphics.yaml");
    let disk_shape_graphics = match fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            DEFAULT_SHAPE_GRAPHICS.to_string()
        }
        Err(error) => return Err(format!("无法检查页面图形文件：{error}")),
    };
    if disk_shape_graphics != project.saved_shape_graphics {
        return Err("页面图形文件已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }

    write_atomic_text(&path, &shape_graphics)?;
    project.saved_shape_graphics = shape_graphics;
    Ok(())
}

#[tauri::command]
fn save_project_motion_document(
    runtime: State<'_, ProjectRuntime>,
    motion_document: String,
) -> Result<(), String> {
    validate_motion_document(&motion_document)?;

    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let path = project.root.join("motion.yaml");
    let disk_motion_document = match fs::symlink_metadata(&path) {
        Ok(metadata) if metadata.file_type().is_file() => {
            let existing = resolve_existing_project_file(&project.root, "motion.yaml")?;
            fs::read_to_string(existing).map_err(|error| format!("无法检查动效文件：{error}"))?
        }
        Ok(_) => return Err("动效路径不是普通文件。".to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            DEFAULT_MOTION_DOCUMENT.to_string()
        }
        Err(error) => return Err(format!("无法检查动效文件：{error}")),
    };
    if disk_motion_document != project.saved_motion_document {
        return Err("动效文件已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }

    write_atomic_text(&path, &motion_document)?;
    project.saved_motion_document = motion_document;
    Ok(())
}

#[tauri::command]
fn save_project_theme(runtime: State<'_, ProjectRuntime>, theme: String) -> Result<(), String> {
    validate_theme_yaml(&theme)?;
    let theme_value: serde_yaml::Value =
        serde_yaml::from_str(&theme).map_err(|error| format!("主题 YAML 无效：{error}"))?;
    let next_name = theme_value
        .get("name")
        .and_then(serde_yaml::Value::as_str)
        .ok_or_else(|| "主题名称无效。".to_string())?;
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    read_project_assets(&project.root, &theme)?;
    let path = &project.manifest.default_theme;
    if read_project_themes(&project.root)?
        .iter()
        .any(|existing| existing.path != *path && existing.name == next_name)
    {
        return Err("已有同名主题，请使用其他名称。".to_string());
    }
    let theme_path = resolve_existing_project_file(&project.root, path)?;
    let disk_theme =
        fs::read_to_string(&theme_path).map_err(|error| format!("无法检查主题文件：{error}"))?;
    if disk_theme != project.saved_theme {
        return Err("主题文件已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }
    let parent = theme_path
        .parent()
        .ok_or_else(|| "主题文件路径无效。".to_string())?;
    let permissions = fs::metadata(&theme_path)
        .map_err(|error| format!("无法读取主题文件权限：{error}"))?
        .permissions();
    let mut temporary =
        NamedTempFile::new_in(parent).map_err(|error| format!("无法准备主题文件：{error}"))?;
    temporary
        .as_file()
        .set_permissions(permissions)
        .map_err(|error| format!("无法保留主题文件权限：{error}"))?;
    temporary
        .write_all(theme.as_bytes())
        .map_err(|error| format!("无法写入主题文件：{error}"))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| format!("无法同步主题文件：{error}"))?;
    let latest_theme = fs::read_to_string(&theme_path)
        .map_err(|error| format!("无法再次检查主题文件：{error}"))?;
    if latest_theme != project.saved_theme {
        return Err("主题文件已被其他程序修改。请先重新打开项目，再继续编辑。".to_string());
    }
    temporary
        .persist(&theme_path)
        .map_err(|error| format!("无法保存主题文件：{}", error.error))?;
    project.saved_theme = theme;
    Ok(())
}

#[tauri::command]
fn save_project_asset(
    runtime: State<'_, ProjectRuntime>,
    filename: String,
    data_url: String,
) -> Result<ProjectAsset, String> {
    let expected_mime_type = validate_asset_filename(&filename)?;
    let (header, encoded) = data_url
        .split_once(',')
        .ok_or_else(|| "图片数据格式无效。".to_string())?;
    let mime_type = header
        .strip_prefix("data:")
        .and_then(|header| header.strip_suffix(";base64"))
        .ok_or_else(|| "图片数据格式无效。".to_string())?;
    if mime_type != expected_mime_type {
        return Err("图片数据格式与文件扩展名不匹配。".to_string());
    }
    if encoded.len() > (10 * 1024 * 1024 * 4 / 3) + 8 {
        return Err("图片大小不能超过 10 MB。".to_string());
    }
    let bytes = BASE64
        .decode(encoded)
        .map_err(|error| format!("图片 Base64 数据无效：{error}"))?;
    if bytes.len() > 10 * 1024 * 1024 {
        return Err("图片大小不能超过 10 MB。".to_string());
    }
    validate_image_bytes(&bytes, expected_mime_type)?;

    let current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_ref()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    let assets_path = project.root.join("assets");
    fs::create_dir_all(&assets_path).map_err(|error| format!("无法创建项目素材目录：{error}"))?;
    let assets_directory =
        fs::canonicalize(&assets_path).map_err(|error| format!("无法访问项目素材目录：{error}"))?;
    if !assets_directory.starts_with(&project.root) || !assets_directory.is_dir() {
        return Err("项目素材目录不在项目目录中。".to_string());
    }
    let asset_path = assets_directory.join(&filename);
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&asset_path)
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::AlreadyExists {
                "项目中已存在同名图片，请重新选择图片。".to_string()
            } else {
                format!("无法创建项目图片：{error}")
            }
        })?;
    file.write_all(&bytes)
        .map_err(|error| format!("无法写入项目图片：{error}"))?;
    file.sync_all()
        .map_err(|error| format!("无法同步项目图片：{error}"))?;
    Ok(ProjectAsset {
        path: format!("assets/{filename}"),
        data_url,
    })
}

#[cfg(test)]
mod tests {
    use super::{
        BASE64, DEFAULT_THEME, load_project, validate_image_bytes, validate_project_name,
        validate_motion_document, validate_relative_path, validate_shape_graphics_document,
        validate_theme_yaml, write_new_project,
    };
    use base64::Engine;

    #[test]
    fn rejects_project_names_that_are_not_safe_directory_names() {
        assert!(validate_project_name("../lesson").is_err());
        assert!(validate_project_name(" lesson ").is_ok());
    }

    #[test]
    fn rejects_project_paths_that_escape_the_root() {
        assert!(validate_relative_path("../outside.md", true).is_err());
        assert!(validate_relative_path("lesson.md", true).is_ok());
    }

    #[test]
    fn creates_and_loads_a_complete_default_project() {
        let parent = tempfile::tempdir().expect("temporary parent directory");
        write_new_project(parent.path(), "课程演示").expect("create project");

        let (_, snapshot) =
            load_project(parent.path().join("课程演示")).expect("load created project");

        assert_eq!(snapshot.manifest.name, "课程演示");
        assert!(snapshot.content.contains("# 新建演示文稿"));
        assert!(parent.path().join("课程演示/exports").is_dir());
        assert!(parent.path().join("课程演示/components").is_dir());
        assert!(parent.path().join("课程演示/graphics.yaml").is_file());
        assert!(parent.path().join("课程演示/motion.yaml").is_file());
        assert_eq!(snapshot.shape_graphics, "schemaVersion: 1\nslides: {}\n");
        assert_eq!(
            snapshot.motion_document,
            "schemaVersion: 2\nslides: {}\ncontentPositions: {}\n"
        );
        assert!(snapshot.themes[0].content.contains("name: classroom"));
    }

    #[test]
    fn validates_page_shape_graphic_documents() {
        assert!(validate_shape_graphics_document("schemaVersion: 1\nslides: {}\n").is_ok());
        assert!(
            validate_shape_graphics_document(
                "schemaVersion: 1\nslides:\n  slide-1:\n    instances:\n      - id: eb77668e-8e95-47fb-a688-f5916f91a82b\n        componentId: shape-group\n        x: 90\n        y: 0\n        width: 20\n        height: 20\n",
            )
            .is_err()
        );
        assert!(validate_shape_graphics_document("schemaVersion: 2\nslides: {}\n").is_err());
    }

    #[test]
    fn validates_motion_document_version_and_page_ids() {
        assert!(validate_motion_document(
            "schemaVersion: 1\nslides: {}\ncontentPositions: {}\n"
        )
        .is_ok());
        assert!(validate_motion_document("schemaVersion: 2\nslides: {}\n").is_ok());
        assert!(validate_motion_document("schemaVersion: 3\nslides: {}\n").is_err());
        assert!(
            validate_motion_document(
                "schemaVersion: 1\nslides:\n  ../outside:\n    steps: []\n"
            )
            .is_err()
        );
    }

    #[test]
    fn validates_theme_files_before_persisting() {
        assert!(validate_theme_yaml(DEFAULT_THEME).is_ok());
        assert!(
            validate_theme_yaml("schemaVersion: 1\nname: bad\ncolors:\n  accent: 'red'\n").is_err()
        );
        assert!(
            validate_theme_yaml("schemaVersion: 1\nname: bad\nbrand:\n  logo: ../logo.png\n")
                .is_err()
        );
        assert!(
            validate_theme_yaml("schemaVersion: 1\nname: bad\ncover:\n  overlayOpacity: 81\n")
                .is_err()
        );
    }

    #[test]
    fn validates_line_elements_without_shape_only_fields() {
        let theme = r##"schemaVersion: 1
name: line-test
colors:
  background: "#ffffff"
  foreground: "#1a2437"
  accent: "#2563c9"
  surface: "#f4f7fb"
  muted: "#667085"
  border: "#ccd4df"
  codeBackground: "#f3f5f8"
typography:
  headingFont: Arial
  bodyFont: Arial
layouts:
  cover:
    id: cover
    name: 封面
    pageType: cover
    elements:
      - id: test-line
        name: 线段
        x: 10
        y: 50
        width: 80
        height: 0
        type: line
        locked: true
        lineDirection: horizontal
        lineReversed: false
        borderColor: "#000000"
        borderWidth: 3.5
layoutDefaults:
  cover: cover
"##;

        assert!(validate_theme_yaml(theme).is_ok());
        let vertical_line = theme
            .replace("y: 50", "y: 10")
            .replace("width: 80", "width: 0")
            .replace("height: 0", "height: 80")
            .replace("lineDirection: horizontal", "lineDirection: vertical");
        assert!(validate_theme_yaml(&vertical_line).is_ok());
        assert!(
            validate_theme_yaml(&theme.replace("borderWidth: 3.5", "borderWidth: 10.1")).is_err()
        );
        assert!(validate_theme_yaml(&theme.replace("width: 80", "width: 0")).is_err());
        assert!(
            validate_theme_yaml(
                &theme.replace("lineDirection: horizontal", "lineDirection: invalid")
            )
            .is_err()
        );
        assert!(validate_theme_yaml(&theme.replace("locked: true", "locked: invalid")).is_err());
    }

    #[test]
    fn validates_chapter_progress_elements_without_shape_only_fields() {
        let theme = r##"schemaVersion: 1
name: progress-test
colors:
  background: "#ffffff"
  foreground: "#1a2437"
  accent: "#2563c9"
  surface: "#f4f7fb"
  muted: "#667085"
  border: "#ccd4df"
  codeBackground: "#f3f5f8"
typography:
  headingFont: Arial
  bodyFont: Arial
layouts:
  cover:
    id: cover
    name: 封面
    pageType: cover
    elements:
      - id: chapter-progress
        name: 章节进度条
        x: 7
        y: 92
        width: 86
        height: 2
        type: chapterProgress
        locked: false
        completedColor: "#b81d2e"
        completedOpacity: 100
        remainingColor: "#a0a0a0"
        remainingOpacity: 100
        showSeparators: true
        separatorColor: "#ffffff"
        separatorOpacity: 100
        separatorWidth: 4
layoutDefaults:
  cover: cover
"##;

        validate_theme_yaml(theme).unwrap_or_else(|error| panic!("{error}"));
        assert!(
            validate_theme_yaml(&theme.replace("separatorWidth: 4", "separatorWidth: 25")).is_err()
        );
        assert!(
            validate_theme_yaml(
                &theme.replace("completedColor: \"#b81d2e\"", "completedColor: red")
            )
            .is_err()
        );
        assert!(
            validate_theme_yaml(&theme.replace("showSeparators: true", "showSeparators: \"true\""))
                .is_err()
        );
    }

    #[test]
    fn validates_reusable_component_references_on_body_elements() {
        let theme = r##"schemaVersion: 1
name: component-test
colors:
  background: "#ffffff"
  foreground: "#1a2437"
  accent: "#2563c9"
  surface: "#f4f7fb"
  muted: "#667085"
  border: "#ccd4df"
  codeBackground: "#f3f5f8"
typography:
  headingFont: Arial
  bodyFont: Arial
layouts:
  content:
    id: content
    name: 正文
    pageType: content
    elements:
      - id: body
        name: 正文内容
        x: 7
        y: 25
        width: 86
        height: 68
        type: shape
        binding: slide.body
        componentIds:
          - list-template
          - table-template
        backgroundColor: "#ffffff"
        color: "#1a2437"
        fontSize: 21
        align: left
        fontWeight: normal
"##;

        validate_theme_yaml(theme).unwrap_or_else(|error| panic!("{error}"));
        let body_inheriting_list_font_size = theme.replace("        fontSize: 21\n", "");
        assert!(validate_theme_yaml(&body_inheriting_list_font_size).is_ok());
        let body_with_empty_font_size =
            theme.replace("        fontSize: 21\n", "        fontSize: null\n");
        assert!(validate_theme_yaml(&body_with_empty_font_size).is_ok());
        let non_body_without_font_size = body_inheriting_list_font_size
            .replace("binding: slide.body", "binding: literal")
            .replace(
                "        componentIds:\n          - list-template\n          - table-template\n",
                "",
            );
        assert!(validate_theme_yaml(&non_body_without_font_size).is_err());
        assert!(validate_theme_yaml(&theme.replace("list-template", "invalid/id")).is_err());
        assert!(validate_theme_yaml(&theme.replace("table-template", "list-template")).is_err());
        assert!(
            validate_theme_yaml(&theme.replace("binding: slide.body", "binding: literal")).is_err()
        );
    }

    #[test]
    fn validates_rectangle_color_opacity_ranges() {
        let theme = DEFAULT_THEME.replace(
            "typography:",
            r##"layouts:
  cover:
    id: cover
    name: 封面
    pageType: cover
    elements:
      - id: title
        name: 标题
        x: 0
        y: 0
        width: 100
        height: 100
        binding: literal
        text: 标题
        backgroundColor: "#ffffff"
        backgroundOpacity: 45
        color: "#000000"
        colorOpacity: 80
        borderColor: "#000000"
        borderOpacity: 25
        backgroundFit: custom
        backgroundPositionX: 25
        backgroundPositionY: 75
        backgroundScale: 180
        fontSize: 32
        align: left
        fontWeight: normal
layoutDefaults:
  cover: cover
typography:"##,
        );

        assert!(validate_theme_yaml(&theme).is_ok());
        assert!(
            validate_theme_yaml(
                &theme.replace("backgroundFit: custom", "backgroundFit: horizontal")
            )
            .is_ok()
        );
        assert!(
            validate_theme_yaml(&theme.replace("backgroundFit: custom", "backgroundFit: vertical"))
                .is_ok()
        );
        assert!(
            validate_theme_yaml(&theme.replace("backgroundOpacity: 45", "backgroundOpacity: 101"))
                .is_err()
        );
        assert!(
            validate_theme_yaml(&theme.replace("backgroundFit: custom", "backgroundFit: unknown"))
                .is_err()
        );
        assert!(
            validate_theme_yaml(
                &theme.replace("backgroundPositionX: 25", "backgroundPositionX: 101")
            )
            .is_err()
        );
        assert!(
            validate_theme_yaml(&theme.replace("backgroundScale: 180", "backgroundScale: 501"))
                .is_err()
        );
    }

    #[test]
    fn validates_image_content_against_its_declared_type() {
        assert!(validate_image_bytes(b"\x89PNG\r\n\x1a\nmore", "image/png").is_ok());
        assert!(validate_image_bytes(b"not an image", "image/png").is_err());
    }

    #[test]
    fn loads_only_theme_referenced_images_into_the_project_snapshot() {
        let parent = tempfile::tempdir().expect("temporary parent directory");
        write_new_project(parent.path(), "品牌封面").expect("create project");
        let project_path = parent.path().join("品牌封面");
        let png = b"\x89PNG\r\n\x1a\nmore";
        std::fs::write(project_path.join("assets/logo.png"), png).expect("write project logo");
        let theme = DEFAULT_THEME.replace(
            "typography:",
            r##"layouts:
  cover:
    id: cover
    name: 封面
    pageType: cover
    elements:
      - id: background
        name: 封面背景
        x: 0
        y: 0
        width: 100
        height: 100
        binding: literal
        text: ""
        backgroundColor: "#ffffff"
        backgroundImage: assets/logo.png
        color: "#ffffff"
        fontSize: 32
        align: left
        fontWeight: normal
layoutDefaults:
  cover: cover
typography:"##,
        );
        std::fs::write(project_path.join("themes/classroom.yaml"), theme).expect("reference logo");

        let (_, snapshot) = load_project(project_path).expect("load project logo");

        let expected = format!("data:image/png;base64,{}", BASE64.encode(png));
        assert_eq!(
            snapshot.assets.get("assets/logo.png").map(String::as_str),
            Some(expected.as_str())
        );
        assert_eq!(snapshot.themes[0].name, "classroom");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ProjectRuntime::default())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::components::list_project_components,
            commands::components::get_project_component,
            commands::components::save_project_component,
            commands::components::delete_project_component,
            create_project,
            open_project,
            open_recent_project,
            activate_project_theme,
            create_project_theme,
            delete_project_theme,
            duplicate_project_theme,
            rename_project_theme,
            save_project_document,
            save_project_motion_document,
            save_project_shape_graphics,
            save_project_theme,
            save_project_asset
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
