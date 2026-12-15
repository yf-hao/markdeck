use crate::ProjectRuntime;
use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
use quick_xml::{Reader, events::Event};
use serde_yaml::Value as YamlValue;
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::State;
use tempfile::NamedTempFile;

const MAX_MARKER_IMAGE_BYTES: usize = 5 * 1024 * 1024;
const SVG_NAMESPACE: &str = "http://www.w3.org/2000/svg";

fn validate_component_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 80
        || !id.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '_' || character == '-'
        })
    {
        return Err("组件 ID 格式无效。".to_string());
    }
    Ok(())
}

fn components_directory(root: &Path, create: bool) -> Result<Option<PathBuf>, String> {
    let root = fs::canonicalize(root).map_err(|error| format!("无法访问项目目录：{error}"))?;
    let path = root.join("components");
    if create {
        fs::create_dir_all(&path).map_err(|error| format!("无法创建组件目录：{error}"))?;
    }
    let metadata = match fs::symlink_metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("无法检查组件目录：{error}")),
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("项目组件目录必须是项目内的普通目录。".to_string());
    }
    let resolved = fs::canonicalize(&path).map_err(|error| format!("无法访问组件目录：{error}"))?;
    if !resolved.starts_with(root) {
        return Err("项目组件目录不在项目目录中。".to_string());
    }
    Ok(Some(resolved))
}

fn read_component(directory: &Path, id: &str) -> Result<Option<serde_json::Value>, String> {
    validate_component_id(id)?;
    let path = directory.join(format!("{id}.yaml"));
    let metadata = match fs::symlink_metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("无法检查组件文件“{id}”：{error}")),
    };
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(format!("组件文件“{id}”必须是普通文件。"));
    }
    let resolved =
        fs::canonicalize(&path).map_err(|error| format!("无法访问组件文件“{id}”：{error}"))?;
    if !resolved.starts_with(directory) {
        return Err(format!("组件文件“{id}”不在组件目录中。"));
    }
    let contents =
        fs::read_to_string(resolved).map_err(|error| format!("无法读取组件文件“{id}”：{error}"))?;
    let component: YamlValue = serde_yaml::from_str(&contents)
        .map_err(|error| format!("组件文件“{id}”的 YAML 无效：{error}"))?;
    let component_id = component
        .get("id")
        .and_then(YamlValue::as_str)
        .ok_or_else(|| format!("组件文件“{id}”缺少有效 ID。"))?;
    if component_id != id {
        return Err(format!("组件文件 ID 与文件名不匹配：“{id}”。"));
    }
    serde_json::to_value(component)
        .map(Some)
        .map_err(|error| format!("无法解析组件文件“{id}”：{error}"))
}

fn validate_component(value: &serde_json::Value) -> Result<&str, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "组件必须是对象。".to_string())?;
    if object
        .get("schemaVersion")
        .and_then(serde_json::Value::as_u64)
        != Some(1)
    {
        return Err("不支持的组件格式版本。".to_string());
    }
    let id = object
        .get("id")
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| "组件 ID 无效。".to_string())?;
    validate_component_id(id)?;
    let name = object
        .get("name")
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| "组件名称无效。".to_string())?;
    if name.trim().is_empty() || name.chars().count() > 64 {
        return Err("组件名称不能为空且不能超过 64 个字符。".to_string());
    }
    if !matches!(
        object.get("type").and_then(serde_json::Value::as_str),
        Some("list" | "table" | "shape")
    ) {
        return Err("组件类型无效。".to_string());
    }
    match object.get("type").and_then(serde_json::Value::as_str) {
        Some("list") => {
            validate_style(
                object
                    .get("itemStyle")
                    .ok_or_else(|| "列表项样式无效。".to_string())?,
                true,
            )?;
            let alternate_styles = object
                .get("alternateItemStyles")
                .and_then(serde_json::Value::as_array)
                .ok_or_else(|| "列表交替样式无效。".to_string())?;
            if alternate_styles.len() > 1 {
                return Err("列表最多支持一种交替样式。".to_string());
            }
            for style in alternate_styles {
                validate_style(style, true)?;
            }
        }
        Some("table") => {
            validate_style(
                object
                    .get("headerStyle")
                    .ok_or_else(|| "表头样式无效。".to_string())?,
                false,
            )?;
            let row_styles = object
                .get("bodyRowStyles")
                .and_then(serde_json::Value::as_array)
                .ok_or_else(|| "表格正文行样式无效。".to_string())?;
            if !(1..=2).contains(&row_styles.len()) {
                return Err("表格必须配置一种或两种正文行样式。".to_string());
            }
            for style in row_styles {
                validate_style(style, false)?;
            }
        }
        Some("shape") => validate_shape_component(object)?,
        _ => return Err("组件类型无效。".to_string()),
    }
    Ok(id)
}

fn validate_shape_component(
    component: &serde_json::Map<String, serde_json::Value>,
) -> Result<(), String> {
    let layout = component
        .get("layout")
        .and_then(serde_json::Value::as_object)
        .ok_or_else(|| "形状组件布局无效。".to_string())?;
    validate_number(layout, "offsetX", -100.0, 100.0, false)?;
    validate_number(layout, "offsetY", -100.0, 100.0, false)?;
    validate_number(layout, "widthPercent", 10.0, 200.0, false)?;
    validate_number(layout, "minHeightPercent", 0.0, 100.0, false)?;
    validate_number(layout, "paddingEm", 0.0, 4.0, false)?;

    let shapes = component
        .get("shapes")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| "形状组件必须包含形状列表。".to_string())?;
    if !(1..=24).contains(&shapes.len()) {
        return Err("形状组件必须包含 1 到 24 个形状。".to_string());
    }

    let mut ids = HashSet::with_capacity(shapes.len());
    for shape in shapes {
        let shape = shape
            .as_object()
            .ok_or_else(|| "形状必须是对象。".to_string())?;
        let id = shape
            .get("id")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "形状 ID 无效。".to_string())?;
        validate_component_id(id)?;
        if !ids.insert(id) {
            return Err("形状 ID 不能重复。".to_string());
        }
        validate_number(shape, "opacity", 0.0, 100.0, true)?;

        match shape.get("type").and_then(serde_json::Value::as_str) {
            Some("rectangle") => {
                for (key, minimum, maximum) in [
                    ("x", 0.0, 100.0),
                    ("y", 0.0, 100.0),
                    ("width", 1.0, 100.0),
                    ("height", 1.0, 100.0),
                    ("strokeWidth", 0.0, 10.0),
                    ("radius", 0.0, 50.0),
                ] {
                    validate_number(shape, key, minimum, maximum, false)?;
                }
                validate_rectangle_extent(shape, "x", "width")?;
                validate_rectangle_extent(shape, "y", "height")?;
                for key in ["fillOpacity", "strokeOpacity"] {
                    validate_number(shape, key, 0.0, 100.0, true)?;
                }
                validate_shape_color(shape, "fillColor")?;
                validate_shape_color(shape, "strokeColor")?;
            }
            Some("line") => {
                for key in ["x1", "y1", "x2", "y2"] {
                    validate_number(shape, key, 0.0, 100.0, false)?;
                }
                validate_number(shape, "strokeWidth", 0.0, 10.0, false)?;
                validate_shape_color(shape, "strokeColor")?;
            }
            _ => return Err("形状类型无效。".to_string()),
        }
    }
    Ok(())
}

fn validate_rectangle_extent(
    shape: &serde_json::Map<String, serde_json::Value>,
    position_key: &str,
    size_key: &str,
) -> Result<(), String> {
    let position = shape
        .get(position_key)
        .and_then(serde_json::Value::as_f64)
        .ok_or_else(|| format!("矩形坐标“{position_key}”无效。"))?;
    let size = shape
        .get(size_key)
        .and_then(serde_json::Value::as_f64)
        .ok_or_else(|| format!("矩形尺寸“{size_key}”无效。"))?;
    if position + size > 200.0 {
        return Err("矩形不能超出形状组合的最大范围。".to_string());
    }
    Ok(())
}

fn validate_shape_color(
    shape: &serde_json::Map<String, serde_json::Value>,
    key: &str,
) -> Result<(), String> {
    let color = shape
        .get(key)
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| format!("形状颜色“{key}”无效。"))?;
    if color.len() != 7
        || !color.starts_with('#')
        || !color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
    {
        return Err(format!("形状颜色“{key}”必须是 6 位十六进制颜色。"));
    }
    Ok(())
}

fn validate_style(style: &serde_json::Value, is_list: bool) -> Result<(), String> {
    let object = style
        .as_object()
        .ok_or_else(|| "组件样式必须是对象。".to_string())?;
    for key in ["backgroundColor", "textColor", "borderColor"] {
        let color = object
            .get(key)
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| format!("组件样式“{key}”无效。"))?;
        if key == "backgroundColor" && color == "transparent" {
            continue;
        }
        if color.len() != 7
            || !color.starts_with('#')
            || !color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
        {
            return Err(format!("组件样式“{key}”必须是 6 位十六进制颜色。"));
        }
    }
    let font_weight = object
        .get("fontWeight")
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| "组件字体粗细无效。".to_string())?;
    if !matches!(font_weight, "normal" | "medium" | "bold") {
        return Err("组件字体粗细无效。".to_string());
    }
    validate_number(object, "fontSize", 8.0, 96.0, false)?;
    if is_list {
        let marker_color = object
            .get("markerColor")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "列表项目符号颜色无效。".to_string())?;
        if marker_color.len() != 7
            || !marker_color.starts_with('#')
            || !marker_color[1..]
                .bytes()
                .all(|byte| byte.is_ascii_hexdigit())
        {
            return Err("列表项目符号颜色必须是 6 位十六进制颜色。".to_string());
        }
        validate_optional_color(object, "markerOverlayColor")?;
        for key in ["markerOpacity", "markerOverlayOpacity"] {
            if object.contains_key(key) {
                validate_number(object, key, 0.0, 100.0, true)?;
            }
        }
        if object.contains_key("markerOverlaySize") {
            validate_number(object, "markerOverlaySize", 1.0, 100.0, true)?;
        }
        let marker = object
            .get("marker")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "列表项目符号无效。".to_string())?;
        if !matches!(
            marker,
            "disc" | "circle" | "square" | "decimal" | "lower-alpha" | "custom-image"
        ) {
            return Err("列表项目符号无效。".to_string());
        }
        let marker_overlay = object
            .get("markerOverlay")
            .map(|value| {
                value
                    .as_str()
                    .ok_or_else(|| "列表项目符号叠加内容无效。".to_string())
            })
            .transpose()?
            .unwrap_or("none");
        if !matches!(marker_overlay, "none" | "decimal" | "lower-alpha") {
            return Err("列表项目符号叠加内容无效。".to_string());
        }
        if marker_overlay != "none"
            && !matches!(marker, "custom-image" | "disc" | "circle" | "square")
        {
            return Err("叠加数字或字母仅适用于图形符号。".to_string());
        }
        if marker == "custom-image" {
            let data_url = object
                .get("markerImageDataUrl")
                .and_then(serde_json::Value::as_str)
                .ok_or_else(|| "自定义项目符号图片无效。".to_string())?;
            validate_marker_image_data_url(data_url)?;
        }
        validate_number(object, "borderWidth", 0.0, 4.0, false)?;
        validate_number(object, "indent", 0.0, f64::MAX, true)?;
        if object.contains_key("markerSize") {
            validate_number(object, "markerSize", 1.0, 96.0, true)?;
        }
        if object.contains_key("markerSpacing") {
            validate_number(object, "markerSpacing", 0.0, f64::MAX, true)?;
        }
        if object.contains_key("markerOffsetX") {
            validate_number(object, "markerOffsetX", -24.0, 24.0, true)?;
        }
        if object.contains_key("markerOffsetY") {
            validate_number(object, "markerOffsetY", -24.0, 24.0, true)?;
        }
        validate_number(object, "itemSpacing", 0.0, 96.0, true)?;
    } else {
        validate_number(object, "paddingX", 0.0, 48.0, true)?;
        validate_number(object, "paddingY", 0.0, 32.0, true)?;
    }
    Ok(())
}

fn validate_optional_color(
    object: &serde_json::Map<String, serde_json::Value>,
    key: &str,
) -> Result<(), String> {
    let Some(value) = object.get(key) else {
        return Ok(());
    };
    let color = value
        .as_str()
        .ok_or_else(|| format!("组件样式“{key}”无效。"))?;
    if color.len() != 7
        || !color.starts_with('#')
        || !color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
    {
        return Err(format!("组件样式“{key}”必须是 6 位十六进制颜色。"));
    }
    Ok(())
}

fn validate_marker_image_data_url(data_url: &str) -> Result<(), String> {
    let invalid = || "自定义项目符号必须是有效且安全的图片。".to_string();
    if data_url.len() > 7_000_000 {
        return Err(invalid());
    }
    let (mime, encoded) = data_url
        .split_once(";base64,")
        .filter(|(prefix, encoded)| {
            !encoded.is_empty()
                && matches!(
                    *prefix,
                    "data:image/png" | "data:image/jpeg" | "data:image/webp" | "data:image/svg+xml"
                )
        })
        .ok_or_else(|| invalid())?;
    let bytes = BASE64.decode(encoded).map_err(|_| invalid())?;
    if bytes.is_empty() || bytes.len() > MAX_MARKER_IMAGE_BYTES {
        return Err(invalid());
    }
    let valid = match mime {
        "data:image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "data:image/jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "data:image/webp" => {
            bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP"
        }
        "data:image/svg+xml" => validate_svg_marker(&bytes).is_ok(),
        _ => false,
    };
    if !valid {
        return Err(invalid());
    }
    Ok(())
}

fn validate_svg_marker(bytes: &[u8]) -> Result<(), String> {
    let source = std::str::from_utf8(bytes).map_err(|_| "SVG 编码无效。".to_string())?;
    let mut reader = Reader::from_str(source);
    let mut depth = 0usize;
    let mut root_seen = false;
    let mut root_closed = false;
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => {
                let element_name = element.name();
                let name = element_name.as_ref();
                if (!root_seen && name != "svg") || root_closed || !is_allowed_svg_tag(name) {
                    return Err("SVG 包含不支持的元素。".to_string());
                }
                root_seen = true;
                validate_svg_attributes(name, &element)?;
                depth += 1;
            }
            Ok(Event::Empty(element)) => {
                let element_name = element.name();
                let name = element_name.as_ref();
                if (!root_seen && name != "svg") || root_closed || !is_allowed_svg_tag(name) {
                    return Err("SVG 包含不支持的元素。".to_string());
                }
                validate_svg_attributes(name, &element)?;
                if !root_seen {
                    root_seen = true;
                    root_closed = true;
                }
            }
            Ok(Event::End(element)) => {
                if depth == 0 {
                    return Err("SVG 结构无效。".to_string());
                }
                let element_name = element.name();
                let name = element_name.as_ref();
                if !is_allowed_svg_tag(name) {
                    return Err("SVG 包含不支持的元素。".to_string());
                }
                depth -= 1;
                if depth == 0 {
                    root_closed = true;
                }
            }
            Ok(Event::Eof) => break,
            Ok(Event::Text(text))
                if text
                    .xml_content(quick_xml::XmlVersion::Implicit1_0)
                    .trim()
                    .is_empty() => {}
            Ok(_) => return Err("SVG 包含不支持的内容。".to_string()),
            Err(_) => return Err("SVG 结构无效。".to_string()),
        }
    }
    if !root_seen || !root_closed || depth != 0 {
        return Err("SVG 结构无效。".to_string());
    }
    Ok(())
}

fn is_allowed_svg_tag(tag: &str) -> bool {
    matches!(
        tag,
        "svg" | "g" | "path" | "rect" | "circle" | "ellipse" | "line" | "polyline" | "polygon"
    )
}

fn validate_svg_attributes(
    tag: &str,
    element: &quick_xml::events::BytesStart<'_>,
) -> Result<(), String> {
    for attribute in element.attributes() {
        let attribute = attribute.map_err(|_| "SVG 属性无效。".to_string())?;
        let name = attribute.key.as_ref();
        let value = attribute
            .normalized_value(quick_xml::XmlVersion::Implicit1_0)
            .map_err(|_| "SVG 属性无效。".to_string())?;
        if !is_allowed_svg_attribute(tag, name, &value) {
            return Err("SVG 包含不支持的属性或外部资源。".to_string());
        }
    }
    Ok(())
}

fn is_allowed_svg_attribute(tag: &str, name: &str, value: &str) -> bool {
    let allowed: &[&str] = match tag {
        "svg" => &["xmlns", "viewBox", "width", "height", "preserveAspectRatio"],
        "g" => &[
            "id",
            "transform",
            "opacity",
            "fill",
            "fill-rule",
            "stroke",
            "stroke-width",
            "stroke-linecap",
            "stroke-linejoin",
            "stroke-opacity",
            "stroke-dasharray",
            "stroke-dashoffset",
        ],
        "path" => &[
            "id",
            "d",
            "transform",
            "opacity",
            "fill",
            "fill-rule",
            "stroke",
            "stroke-width",
            "stroke-linecap",
            "stroke-linejoin",
            "stroke-opacity",
            "stroke-dasharray",
            "stroke-dashoffset",
        ],
        "rect" => &[
            "id",
            "x",
            "y",
            "width",
            "height",
            "rx",
            "ry",
            "transform",
            "opacity",
            "fill",
            "fill-rule",
            "stroke",
            "stroke-width",
            "stroke-linecap",
            "stroke-linejoin",
            "stroke-opacity",
        ],
        "circle" => &[
            "id",
            "cx",
            "cy",
            "r",
            "transform",
            "opacity",
            "fill",
            "fill-rule",
            "stroke",
            "stroke-width",
            "stroke-opacity",
        ],
        "ellipse" => &[
            "id",
            "cx",
            "cy",
            "rx",
            "ry",
            "transform",
            "opacity",
            "fill",
            "fill-rule",
            "stroke",
            "stroke-width",
            "stroke-opacity",
        ],
        "line" => &[
            "id",
            "x1",
            "y1",
            "x2",
            "y2",
            "transform",
            "opacity",
            "stroke",
            "stroke-width",
            "stroke-linecap",
            "stroke-linejoin",
            "stroke-opacity",
        ],
        "polyline" | "polygon" => &[
            "id",
            "points",
            "transform",
            "opacity",
            "fill",
            "fill-rule",
            "stroke",
            "stroke-width",
            "stroke-linecap",
            "stroke-linejoin",
            "stroke-opacity",
        ],
        _ => return false,
    };
    if !allowed.contains(&name) || value.len() > 100_000 {
        return false;
    }
    if name == "xmlns" {
        return tag == "svg" && value == SVG_NAMESPACE;
    }
    match name {
        "id" => {
            value
                .chars()
                .next()
                .is_some_and(|first| first.is_ascii_alphabetic() || first == '_')
                && value
                    .chars()
                    .all(|character| character.is_ascii_alphanumeric() || "_-.".contains(character))
        }
        "fill" | "stroke" => {
            value == "none"
                || value == "currentColor"
                || (value.starts_with('#')
                    && matches!(value.len(), 4 | 5 | 7 | 9)
                    && value[1..].bytes().all(|byte| byte.is_ascii_hexdigit()))
                || (!value.is_empty() && value.bytes().all(|byte| byte.is_ascii_alphabetic()))
        }
        "stroke-linecap" => matches!(value, "butt" | "round" | "square"),
        "stroke-linejoin" => matches!(value, "arcs" | "bevel" | "miter" | "miter-clip" | "round"),
        "fill-rule" => matches!(value, "nonzero" | "evenodd"),
        "preserveAspectRatio" => value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte.is_ascii_whitespace()),
        "d" => value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || b".,+- eEMmZzLlHhVvCcSsQqTtAa".contains(&byte)),
        "viewBox" | "points" => value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || b".,+- eE".contains(&byte)),
        "transform" => value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".,+- ()".contains(&byte)),
        "width" | "height" => value
            .strip_suffix('%')
            .unwrap_or(value)
            .parse::<f64>()
            .is_ok_and(|number| number.is_finite() && number >= 0.0),
        _ => value
            .parse::<f64>()
            .is_ok_and(|number| number.is_finite() && number >= 0.0),
    }
}

fn validate_number(
    object: &serde_json::Map<String, serde_json::Value>,
    key: &str,
    minimum: f64,
    maximum: f64,
    integer: bool,
) -> Result<(), String> {
    let number = object
        .get(key)
        .and_then(serde_json::Value::as_f64)
        .ok_or_else(|| format!("组件样式“{key}”必须是数字。"))?;
    if !(minimum..=maximum).contains(&number) || (integer && number.fract() != 0.0) {
        return Err(format!("组件样式“{key}”超出允许范围。"));
    }
    Ok(())
}

fn list_components(root: &Path) -> Result<Vec<serde_json::Value>, String> {
    let Some(directory) = components_directory(root, false)? else {
        return Ok(Vec::new());
    };
    let entries = fs::read_dir(&directory).map_err(|error| format!("无法读取组件目录：{error}"))?;
    let mut components = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("无法读取组件目录项：{error}"))?;
        let path = entry.path();
        if path.extension().and_then(|extension| extension.to_str()) != Some("yaml") {
            continue;
        }
        let id = path
            .file_stem()
            .and_then(|filename| filename.to_str())
            .ok_or_else(|| "组件文件名无效。".to_string())?;
        let component = read_component(&directory, id)?
            .ok_or_else(|| format!("组件文件“{id}”在读取前已消失。"))?;
        components.push(component);
    }
    components.sort_by(|first, second| {
        first
            .get("name")
            .and_then(serde_json::Value::as_str)
            .cmp(&second.get("name").and_then(serde_json::Value::as_str))
    });
    Ok(components)
}

fn get_component(root: &Path, id: &str) -> Result<Option<serde_json::Value>, String> {
    validate_component_id(id)?;
    let Some(directory) = components_directory(root, false)? else {
        return Ok(None);
    };
    read_component(&directory, id)
}

fn save_component(root: &Path, component: &serde_json::Value) -> Result<(), String> {
    let id = validate_component(component)?;
    let directory =
        components_directory(root, true)?.ok_or_else(|| "无法访问组件目录。".to_string())?;
    let path = directory.join(format!("{id}.yaml"));
    match fs::symlink_metadata(&path) {
        Ok(metadata) => {
            if metadata.file_type().is_symlink() || !metadata.is_file() {
                return Err(format!("组件文件“{id}”必须是普通文件。"));
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("无法检查组件文件“{id}”：{error}")),
    }
    let contents =
        serde_yaml::to_string(component).map_err(|error| format!("无法生成组件 YAML：{error}"))?;
    let mut temporary =
        NamedTempFile::new_in(&directory).map_err(|error| format!("无法准备组件文件：{error}"))?;
    temporary
        .write_all(contents.as_bytes())
        .map_err(|error| format!("无法写入组件文件：{error}"))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| format!("无法同步组件文件：{error}"))?;
    temporary
        .persist(&path)
        .map_err(|error| format!("无法保存组件文件：{}", error.error))?;
    Ok(())
}

fn delete_component(root: &Path, id: &str) -> Result<(), String> {
    validate_component_id(id)?;
    let Some(directory) = components_directory(root, false)? else {
        return Err(format!("组件“{id}”不存在。"));
    };
    let path = directory.join(format!("{id}.yaml"));
    let metadata =
        fs::symlink_metadata(&path).map_err(|error| format!("无法检查组件文件“{id}”：{error}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(format!("组件文件“{id}”必须是普通文件。"));
    }
    fs::remove_file(path).map_err(|error| format!("无法删除组件“{id}”：{error}"))
}

#[tauri::command]
pub fn list_project_components(
    runtime: State<'_, ProjectRuntime>,
) -> Result<Vec<serde_json::Value>, String> {
    let current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_ref()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    list_components(&project.root)
}

#[tauri::command]
pub fn get_project_component(
    runtime: State<'_, ProjectRuntime>,
    id: String,
) -> Result<Option<serde_json::Value>, String> {
    let current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_ref()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    get_component(&project.root, &id)
}

#[tauri::command]
pub fn save_project_component(
    runtime: State<'_, ProjectRuntime>,
    component: serde_json::Value,
) -> Result<(), String> {
    let mut current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_mut()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    save_component(&project.root, &component)
}

#[tauri::command]
pub fn delete_project_component(
    runtime: State<'_, ProjectRuntime>,
    id: String,
) -> Result<(), String> {
    let current = runtime
        .0
        .lock()
        .map_err(|_| "项目状态暂时不可用。".to_string())?;
    let project = current
        .as_ref()
        .ok_or_else(|| "当前没有打开的项目。".to_string())?;
    delete_component(&project.root, &id)
}

#[cfg(test)]
mod tests {
    use super::{
        delete_component, get_component, list_components, save_component, validate_component,
        validate_component_id,
    };
    use serde_json::json;

    fn valid_list_component() -> serde_json::Value {
        json!({
            "schemaVersion": 1,
            "id": "list-template",
            "name": "列表",
            "type": "list",
            "itemStyle": {
                "marker": "disc",
                "markerColor": "#2874e8",
                "markerOverlay": "none",
                "textColor": "#1a2437",
                "backgroundColor": "#ffffff",
                "borderColor": "#ccd4df",
                "borderWidth": 0,
                "fontSize": 18,
                "fontWeight": "normal",
                "indent": 24,
                "markerSize": 8,
                "markerSpacing": 8,
                "markerOffsetX": 0,
                "markerOffsetY": 0,
                "itemSpacing": 12
            },
            "alternateItemStyles": []
        })
    }

    fn valid_shape_component() -> serde_json::Value {
        json!({
            "schemaVersion": 1,
            "id": "shape-group",
            "name": "形状组合",
            "type": "shape",
            "layout": {
                "offsetX": 0,
                "offsetY": 0,
                "widthPercent": 100,
                "minHeightPercent": 0,
                "paddingEm": 0.5
            },
            "shapes": [
                {
                    "id": "rectangle-1",
                    "type": "rectangle",
                    "x": 0,
                    "y": 0,
                    "width": 100,
                    "height": 100,
                    "fillColor": "#2563c9",
                    "fillOpacity": 16,
                    "strokeColor": "#2563c9",
                    "strokeOpacity": 0,
                    "strokeWidth": 0,
                    "radius": 2,
                    "opacity": 100
                },
                {
                    "id": "line-1",
                    "type": "line",
                    "x1": 0,
                    "y1": 0,
                    "x2": 100,
                    "y2": 100,
                    "strokeColor": "#123456",
                    "strokeWidth": 2,
                    "opacity": 100
                }
            ]
        })
    }

    #[test]
    fn validates_stable_component_ids() {
        assert!(validate_component_id("list-template_1").is_ok());
        assert!(validate_component_id("../outside").is_err());
        assert!(validate_component_id("component/name").is_err());
    }

    #[test]
    fn rejects_invalid_component_metadata_before_persistence() {
        let valid = valid_list_component();
        assert_eq!(validate_component(&valid), Ok("list-template"));

        let invalid = json!({
            "schemaVersion": 2,
            "id": "../outside",
            "name": "列表",
            "type": "list"
        });
        assert!(validate_component(&invalid).is_err());

        let invalid_style = json!({
            "schemaVersion": 1,
            "id": "list-template",
            "name": "列表",
            "type": "list",
            "itemStyle": {
                "marker": "url(javascript:alert(1))",
                "markerColor": "#2874e8",
                "textColor": "#1a2437",
                "backgroundColor": "#ffffff",
                "borderColor": "#ccd4df",
                "borderWidth": 0,
                "fontSize": 18,
                "fontWeight": "normal",
                "indent": 24,
                "itemSpacing": 12
            },
            "alternateItemStyles": []
        });
        assert!(validate_component(&invalid_style).is_err());
    }

    #[test]
    fn validates_shapes_at_the_body_edge_and_allows_their_extent_to_overflow() {
        let mut component = valid_shape_component();
        component["shapes"][0]["x"] = json!(100);
        component["shapes"][0]["width"] = json!(50);
        component["shapes"][0]["y"] = json!(100);
        component["shapes"][0]["height"] = json!(50);
        assert!(validate_component(&component).is_ok());

        component["shapes"][0]["x"] = json!(101);
        assert!(validate_component(&component).is_err());
    }

    #[test]
    fn validates_and_persists_shape_components() {
        let shape = valid_shape_component();
        assert_eq!(validate_component(&shape), Ok("shape-group"));

        let project = tempfile::tempdir().expect("temporary project directory");
        save_component(project.path(), &shape).expect("save shape component");
        assert_eq!(
            get_component(project.path(), "shape-group").expect("read shape component"),
            Some(shape.clone())
        );
        assert_eq!(
            list_components(project.path()).expect("list shape component"),
            vec![shape.clone()]
        );

        let mut overflow_decoration = shape.clone();
        overflow_decoration["shapes"][0]["x"] = json!(100);
        overflow_decoration["shapes"][0]["y"] = json!(80);
        overflow_decoration["shapes"][0]["width"] = json!(60);
        overflow_decoration["shapes"][1]["x1"] = json!(0);
        overflow_decoration["shapes"][1]["y2"] = json!(100);
        assert!(validate_component(&overflow_decoration).is_ok());

        let mut out_of_range_rectangle = shape.clone();
        out_of_range_rectangle["shapes"][0]["x"] = json!(101);
        out_of_range_rectangle["shapes"][0]["width"] = json!(30);
        assert!(validate_component(&out_of_range_rectangle).is_err());

        let mut invalid_color = shape.clone();
        invalid_color["shapes"][0]["fillColor"] = json!("red");
        assert!(validate_component(&invalid_color).is_err());

        let mut duplicate_ids = shape.clone();
        duplicate_ids["shapes"][1]["id"] = json!("rectangle-1");
        assert!(validate_component(&duplicate_ids).is_err());

        let mut invalid_layout = shape;
        invalid_layout["layout"]["widthPercent"] = json!(201);
        assert!(validate_component(&invalid_layout).is_err());
    }

    #[test]
    fn accepts_transparent_component_backgrounds_but_not_transparent_text_colors() {
        let mut list = valid_list_component();
        list["itemStyle"]["backgroundColor"] = json!("transparent");
        assert!(validate_component(&list).is_ok());

        list["itemStyle"]["textColor"] = json!("transparent");
        assert!(validate_component(&list).is_err());

        let mut table = json!({
            "schemaVersion": 1,
            "id": "table-template",
            "name": "表格",
            "type": "table",
            "headerStyle": {
                "backgroundColor": "transparent",
                "textColor": "#1a2437",
                "borderColor": "#ccd4df",
                "fontSize": 16,
                "fontWeight": "bold",
                "paddingX": 10,
                "paddingY": 8
            },
            "bodyRowStyles": [{
                "backgroundColor": "transparent",
                "textColor": "#1a2437",
                "borderColor": "#ccd4df",
                "fontSize": 16,
                "fontWeight": "normal",
                "paddingX": 10,
                "paddingY": 8
            }]
        });
        assert!(validate_component(&table).is_ok());

        table["bodyRowStyles"][0]["borderColor"] = json!("transparent");
        assert!(validate_component(&table).is_err());
    }

    #[test]
    fn validates_custom_marker_images_before_persistence() {
        use base64::{Engine, engine::general_purpose::STANDARD as BASE64};

        let mut valid = valid_list_component();
        valid["itemStyle"]["marker"] = json!("custom-image");
        valid["itemStyle"]["markerImageDataUrl"] = json!("data:image/png;base64,iVBORw0KGgo=");
        assert!(validate_component(&valid).is_ok());

        let safe_svg = BASE64.encode(
            br##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#2874e8"/></svg>"##,
        );
        valid["itemStyle"]["markerImageDataUrl"] =
            json!(format!("data:image/svg+xml;base64,{safe_svg}"));
        assert!(validate_component(&valid).is_ok());

        let unsafe_svg = BASE64
            .encode(br#"<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>"#);
        valid["itemStyle"]["markerImageDataUrl"] =
            json!(format!("data:image/svg+xml;base64,{unsafe_svg}"));
        assert!(validate_component(&valid).is_err());

        valid["itemStyle"]["markerImageDataUrl"] = json!("data:image/png;base64,PHN2Zy8+");
        assert!(validate_component(&valid).is_err());
    }

    #[test]
    fn validates_geometric_and_custom_marker_overlays_and_accepts_legacy_styles_without_them() {
        let mut component = valid_list_component();
        component["itemStyle"]["markerOverlay"] = json!("decimal");
        component["itemStyle"]["marker"] = json!("decimal");
        assert!(validate_component(&component).is_err());

        for marker in ["disc", "circle", "square"] {
            component["itemStyle"]["marker"] = json!(marker);
            assert!(validate_component(&component).is_ok());
        }

        component["itemStyle"]["marker"] = json!("custom-image");
        component["itemStyle"]["markerImageDataUrl"] = json!("data:image/png;base64,iVBORw0KGgo=");
        assert!(validate_component(&component).is_ok());

        component["itemStyle"]["markerOverlay"] = json!("lower-alpha");
        assert!(validate_component(&component).is_ok());

        component["itemStyle"]["markerOverlay"] = json!("upper-alpha");
        assert!(validate_component(&component).is_err());

        component["itemStyle"]
            .as_object_mut()
            .expect("list item style")
            .remove("markerOverlay");
        assert!(validate_component(&component).is_ok());
    }

    #[test]
    fn accepts_unbounded_marker_spacing_and_indent_and_legacy_styles_without_them() {
        let mut component = valid_list_component();
        component["itemStyle"]["markerSpacing"] = json!(10_000);
        assert!(validate_component(&component).is_ok());

        component["itemStyle"]["indent"] = json!(10_000);
        assert!(validate_component(&component).is_ok());

        component["itemStyle"]
            .as_object_mut()
            .expect("list item style")
            .remove("markerSpacing");
        assert!(validate_component(&component).is_ok());
    }

    #[test]
    fn validates_marker_size_and_accepts_legacy_styles_without_it() {
        let mut component = valid_list_component();
        component["itemStyle"]["markerSize"] = json!(96);
        assert!(validate_component(&component).is_ok());

        component["itemStyle"]["markerSize"] = json!(0);
        assert!(validate_component(&component).is_err());

        component["itemStyle"]
            .as_object_mut()
            .expect("list item style")
            .remove("markerSize");
        assert!(validate_component(&component).is_ok());
    }

    #[test]
    fn validates_marker_offsets_and_accepts_legacy_styles_without_them() {
        let mut component = valid_list_component();
        component["itemStyle"]["markerOffsetX"] = json!(24);
        component["itemStyle"]["markerOffsetY"] = json!(-24);
        assert!(validate_component(&component).is_ok());

        component["itemStyle"]["markerOffsetX"] = json!(25);
        assert!(validate_component(&component).is_err());

        component["itemStyle"]
            .as_object_mut()
            .expect("list item style")
            .remove("markerOffsetX");
        component["itemStyle"]
            .as_object_mut()
            .expect("list item style")
            .remove("markerOffsetY");
        assert!(validate_component(&component).is_ok());
    }

    #[test]
    fn persists_reads_lists_and_deletes_components_in_the_project_directory() {
        let project = tempfile::tempdir().expect("temporary project directory");
        let component = valid_list_component();
        let component_path = project.path().join("components/list-template.yaml");

        assert!(
            list_components(project.path())
                .expect("legacy project components")
                .is_empty()
        );
        assert_eq!(
            get_component(project.path(), "list-template").expect("missing component"),
            None
        );

        save_component(project.path(), &component).expect("save component");
        assert!(component_path.is_file());
        assert_eq!(
            get_component(project.path(), "list-template").expect("read component"),
            Some(component.clone())
        );
        assert_eq!(
            list_components(project.path()).expect("list components"),
            vec![component]
        );

        delete_component(project.path(), "list-template").expect("delete component");
        assert!(!component_path.exists());
        assert!(
            list_components(project.path())
                .expect("empty component library")
                .is_empty()
        );
    }
}
