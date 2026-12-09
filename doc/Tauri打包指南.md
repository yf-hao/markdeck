# Tauri 打包时的字体支持

## ✅ 实现完成

本文档说明如何在 Tauri 应用打包后正确加载自定义字体。

## 核心设计

### 多路径支持

字体系统支持两种运行环境：

| 环境 | CSS 文件 | 路径协议 | 说明 |
|------|---------|--------|------|
| **开发** (npm run dev) | `generated-fonts.css` | `/fonts/xxx.ttf` | Vite dev server 直接访问 |
| **打包后** (Tauri desktop app) | `generated-fonts-tauri.css` | `asset://fonts/xxx.ttf` | Tauri asset 协议 |

### 自动切换机制

在 `src/main.tsx` 中实现环境检测：

```typescript
const isTauriApp = '__TAURI__' in window
const fontsCssPath = isTauriApp ? './generated-fonts-tauri.css' : './generated-fonts.css'
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = fontsCssPath
document.head.appendChild(link)
```

## 文件结构

```
markdeck/
├── public/fonts/                      # 字体文件存储位置
│   ├── msyh.ttc
│   ├── noto-sans-*.ttf
│   └── ...
├── scripts/
│   └── prepare-fonts.mjs              # 生成脚本（产生两个 CSS 文件）
├── src/
│   ├── generated-fonts.css            # ✅ 开发版本 (git-ignored)
│   ├── generated-fonts-tauri.css      # ✅ Tauri 版本 (git-ignored)
│   └── main.tsx                       # ✅ 动态加载 CSS
└── src-tauri/
    └── tauri.conf.json                # ✅ 配置资源打包
```

## 实现步骤总结

### 1️⃣ 字体生成脚本 (scripts/prepare-fonts.mjs)

脚本现已生成 **两个** CSS 文件：

- **`src/generated-fonts.css`** - 用于开发
  ```css
  @font-face {
    font-family: 'Microsoft YaHei';
    src: url('/fonts/msyh.ttc') format('truetype-collection');
  }
  ```

- **`src/generated-fonts-tauri.css`** - 用于 Tauri 应用
  ```css
  @font-face {
    font-family: 'Microsoft YaHei';
    src: url('asset://fonts/msyh.ttc') format('truetype-collection');
  }
  ```

**运行生成**：
```bash
npm run prepare-fonts          # 一次性运行
npm run dev                    # 开发时会自动运行 (predev hook)
npm run build                  # 构建时会自动运行 (prebuild hook)
```

### 2️⃣ 动态 CSS 加载 (src/main.tsx)

✅ 已实现：在启动时根据运行环境选择正确的 CSS 文件

```typescript
// 检测是否在 Tauri 应用中运行
const isTauriApp = '__TAURI__' in window

// 选择对应的 CSS 文件
const fontsCssPath = isTauriApp ? './generated-fonts-tauri.css' : './generated-fonts.css'

// 动态加载
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = fontsCssPath
document.head.appendChild(link)
```

### 3️⃣ Tauri 资源配置 (src-tauri/tauri.conf.json)

✅ 已实现：在 `bundle` 配置中声明资源文件夹

```json
{
  "bundle": {
    "resources": [
      "../public/fonts"
    ]
  }
}
```

**作用**：告诉 Tauri 在打包时包含 `public/fonts/` 目录中的所有文件

### 4️⃣ Vite 构建配置

✅ 无需修改：Vite 默认将 `public/` 目录复制到 `dist/`

打包后文件结构：
```
dist/
├── fonts/
│   ├── msyh.ttc
│   ├── noto-sans-*.ttf
│   └── ...
├── generated-fonts-tauri.css
└── ...
```

Tauri 会将整个 `dist/` 目录打包到应用中，字体文件可通过 `asset://` 协议访问。

## 验证步骤

### 开发环境验证

```bash
npm run dev
# 打开浏览器，查看字体是否正常加载
# 检查浏览器控制台，应该看到 `/fonts/xxx.ttf` 的请求
```

### Tauri 应用验证

```bash
# 启动 Tauri 开发窗口
npm run tauri dev

# 或构建应用
npm run tauri build

# 打开应用后，检查：
# 1. 字体是否正常显示（例如在主题编辑器中选择字体）
# 2. 浏览器开发工具查看是否有 `asset://fonts/xxx.ttf` 的加载
# 3. 导出 HTML 时，字体应该被正确嵌入
```

## 导出 HTML 时的字体

当用户导出为 HTML 文件时，可选择：

1. **嵌入字体** - 完整独立的 HTML 文件
   - CSS 中使用 `base64` 编码的字体数据
   - 文件较大但完全独立

2. **引用外部字体** - 轻量级 HTML
   - 需要与字体文件一起分发
   - 文件大小较小

当前实现：在导出器中判断环境并处理相应的字体加载方式。

## 故障排查

### 问题：Tauri 应用中字体不加载

**检查清单**：
1. 验证 `public/fonts/` 中确实有字体文件
2. 检查 `src-tauri/tauri.conf.json` 中是否配置了 `"resources"` 字段
3. 确保 `src/generated-fonts-tauri.css` 使用了 `asset://` 路径
4. 在浏览器开发工具中查看网络请求，确认 `asset://fonts/xxx.ttf` 的加载状态

### 问题：开发环境字体加载失败

**检查清单**：
1. 验证 `npm run prepare-fonts` 是否成功运行
2. 检查 `src/generated-fonts.css` 中是否使用了 `/fonts/` 路径
3. 确保 Vite dev server 正在运行

### 问题：导出的 HTML 中字体无法使用

这取决于导出器的实现方式。参考 `src/exporter/` 中的导出逻辑。

## 打包命令参考

```bash
# 开发
npm run dev              # 启动 Vite dev server + predev hook 自动运行

# 构建（用于网页版本）
npm run build            # 执行 prebuild hook + Vite build
npm run preview          # 预览构建结果

# Tauri 开发
npm run tauri dev        # 启动 Tauri 开发窗口

# Tauri 构建
npm run tauri build      # 编译 Rust 后端 + 打包应用
# 生成文件位置：
# - Windows: src-tauri/target/release/MarkDeck.exe
# - macOS: src-tauri/target/release/bundle/macos/MarkDeck.app
# - Linux: src-tauri/target/release/MarkDeck 或其他格式
```

## 其他环境部署

### Web 服务器部署

如果将应用部署到网站，确保：

1. 更新 CSS 路径为相对于网站根目录的路径
   ```css
   @font-face {
     src: url('/path/to/fonts/xxx.ttf');
   }
   ```

2. 或使用相对路径
   ```css
   @font-face {
     src: url('./fonts/xxx.ttf');
   }
   ```

### 其他桌面应用框架

如果未来迁移到其他框架（Electron、NW.js 等），需要：
1. 修改路径协议（如 `file://` 或 `app://`）
2. 更新资源打包配置
3. 修改 `src/main.tsx` 中的环境检测逻辑

## 总结

| 功能 | 状态 | 说明 |
|------|------|------|
| 字体自动扫描 | ✅ | `scripts/prepare-fonts.mjs` |
| 多环境 CSS 生成 | ✅ | 开发版 + Tauri 版 |
| 动态路径加载 | ✅ | `src/main.tsx` 自动检测 |
| Tauri 资源配置 | ✅ | `src-tauri/tauri.conf.json` |
| 开发环境测试 | ✅ | 可用 |
| Tauri 应用测试 | 📋 | 待用户验证 |
| 生产打包 | 📋 | 待用户测试 dmg/exe |

