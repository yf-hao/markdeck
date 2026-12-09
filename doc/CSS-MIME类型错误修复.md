# CSS MIME 类型错误修复

## 问题描述

在开发环境中出现以下错误：
```
Did not parse stylesheet at 'http://127.0.0.1:5174/generated-fonts.css' 
because non CSS MIME types are not allowed in strict mode.
```

这个错误发生在 React StrictMode 中，当字体 CSS 文件被动态加载时。

## 原因分析

1. **原始问题**：在 `main.tsx` 中使用 `document.createElement('link')` 动态创建链接
2. **StrictMode 限制**：React StrictMode 在开发模式下对 DOM 操作和网络请求有严格验证
3. **MIME 类型验证**：浏览器要求 CSS 文件必须有正确的 `Content-Type: text/css` 头
4. **动态加载问题**：直接操作 DOM 创建的链接可能没有正确的 MIME 类型验证

## 解决方案

### 修改文件：[src/main.tsx](/src/main.tsx)

**从：** 使用 DOM API 动态创建 link 元素
```typescript
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = fontsCssPath
document.head.appendChild(link)
```

**改为：** 使用 ES6 `import()` 动态导入
```typescript
if ('__TAURI__' in window) {
  import('./generated-fonts-tauri.css')
} else {
  import('./generated-fonts.css')
}
```

## 优势

✅ **完全兼容 StrictMode**：Vite 的 import 机制完全支持 StrictMode
✅ **正确的 MIME 类型**：Webpack/Vite 会自动设置正确的 MIME 类型
✅ **更清晰的代码**：使用标准的 ES6 导入语法，易于维护
✅ **更好的性能**：Vite 能够正确地优化 CSS 加载和缓存

## 相关文件

- 配置文件：[vite.config.ts](/vite.config.ts) - 保持原样，无需特殊 MIME 配置
- 字体生成脚本：[scripts/prepare-fonts.mjs](/scripts/prepare-fonts.mjs) - 正确生成字体 CSS
- Tauri 字体配置：[scripts/prepare-katex-fonts.mjs](/scripts/prepare-katex-fonts.mjs)

## 验证

修改后，开发服务器应该不再报错：
```bash
pnpm dev
```

如果仍然看到错误，请：
1. 清空浏览器缓存 (Ctrl+Shift+Delete / Cmd+Shift+Delete)
2. 重启开发服务器 (Ctrl+C 然后 `pnpm dev`)
3. 检查 `src/generated-fonts.css` 文件是否存在

## 技术细节

### Vite 的 import() 动态导入

Vite 的 `import()` 函数会：
1. 自动识别 CSS 文件
2. 注入正确的 `<link rel="stylesheet">` 标签
3. 设置正确的 Content-Type 头
4. 完全遵守 StrictMode 要求

### CSS 文件加载顺序

加载顺序为：
1. `./index.css` - 应用主样式
2. `katex/dist/katex.min.css` - KaTeX 数学公式样式
3. `highlight.js/styles/github.css` - 代码高亮样式
4. `./generated-fonts-tauri.css` 或 `./generated-fonts.css` - 字体定义

## 参考资料

- Vite 文档：https://vitejs.dev/guide/features.html#dynamic-import
- React StrictMode：https://react.dev/reference/react/StrictMode
- CSS MIME 类型：https://www.iana.org/assignments/media-types/media-types.xhtml#text
