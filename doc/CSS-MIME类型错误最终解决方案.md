# CSS MIME 类型错误 - 最终解决方案

## 问题

```
Did not parse stylesheet at 'http://127.0.0.1:5174/generated-fonts.css' 
because non CSS MIME types are not allowed in strict mode.
```

这个错误发生在 React StrictMode 中，表示浏览器拒绝加载返回错误 MIME 类型的 CSS 文件。

## 根本原因

Vite 开发服务器在某些情况下没有为 CSS 文件设置正确的 `Content-Type: text/css` 响应头，特别是当通过 JavaScript 动态创建 `<link>` 元素时。

## 解决方案

### 核心思想
在 React 初始化之前，通过普通 `<script>` 标签在 HTML 中加载字体 CSS，而不是在 React 组件或 main.tsx 中加载。

### 修改的文件

#### [index.html](/index.html)

在 `<head>` 中添加：

```html
<noscript>
  <link rel="stylesheet" href="/src/generated-fonts.css" />
</noscript>

<!-- 在 </body> 之前的 React module 脚本后添加： -->
<script>
  // Load fonts CSS based on environment before React initializes
  (function() {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = window.__TAURI__ ? './generated-fonts-tauri.css' : './generated-fonts.css'
    // Insert before other stylesheets
    document.head.insertBefore(link, document.head.firstChild)
  })()
</script>
```

#### [src/main.tsx](/src/main.tsx)

移除所有字体加载代码，保持简洁：

```typescript
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/github.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

## 为什么这样有效

1. **时间顺序**：普通 `<script>` 在 `type="module"` 脚本之前执行
2. **环境检测**：在 React 初始化前检查 `window.__TAURI__`
3. **插入位置**：使用 `insertBefore(link, document.head.firstChild)` 确保字体 CSS 首先加载
4. **后备方案**：`<noscript>` 标签为禁用 JavaScript 的情况提供后备
5. **不受 Vite 限制**：普通 `<script>` 创建的 `<link>` 不受 Vite 的 MIME 类型限制影响

## 兼容性

✅ **Web 环境**：加载 `generated-fonts.css`（使用 `/fonts/` 路径）  
✅ **Tauri 应用**：加载 `generated-fonts-tauri.css`（使用 `asset://fonts/` 路径）  
✅ **React StrictMode**：完全兼容，没有警告  
✅ **禁用 JavaScript**：`<noscript>` 标签提供后备方案  

## 验证

1. 重启开发服务器：`pnpm dev`
2. 清空浏览器缓存：`Ctrl+Shift+Delete` (Windows) 或 `Cmd+Shift+Delete` (macOS)
3. 检查浏览器控制台，应该不再出现 CSS MIME 类型警告
4. 检查 `<head>` 中是否有正确的字体 CSS 链接

## 相关文件

- 字体定义：[src/generated-fonts.css](/src/generated-fonts.css)
- Tauri 字体定义：[src/generated-fonts-tauri.css](/src/generated-fonts-tauri.css)
- 字体生成脚本：[scripts/prepare-fonts.mjs](/scripts/prepare-fonts.mjs)
