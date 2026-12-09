# Tauri 字体打包 - 快速参考

## 核心概念

| 场景 | 路径 | CSS 文件 |
|------|------|---------|
| **浏览器开发** | `/fonts/xxx.ttf` | `generated-fonts.css` |
| **Tauri 应用** | `asset://fonts/xxx.ttf` | `generated-fonts-tauri.css` |

## 文件结构

```
markdeck/
├── public/fonts/
│   └── *.ttf, *.woff2, etc.          # 添加字体到这里
├── scripts/
│   └── prepare-fonts.mjs             # 生成脚本
├── src/
│   ├── generated-fonts.css           # 自动生成（开发版）
│   ├── generated-fonts-tauri.css     # 自动生成（Tauri版）
│   └── main.tsx                      # 自动加载相应版本
└── src-tauri/
    └── tauri.conf.json               # 配置资源路径
```

## 自动化流程

```
1. 添加字体到 public/fonts/
   ↓
2. 运行任何 npm 命令（npm run dev/build）
   ↓
3. predev/prebuild hook 自动触发 prepare-fonts.mjs
   ↓
4. 脚本生成两个 CSS 文件
   ↓
5. main.tsx 在运行时自动选择正确的 CSS
   ↓
6. 完成！🎉
```

## 快速命令

```bash
# 生成字体文件
npm run prepare-fonts

# 开发环境测试
npm run dev
# 验证：浏览器请求应该是 `/fonts/xxx.ttf`

# Tauri 应用测试
npm run tauri dev
# 验证：浏览器请求应该是 `asset://fonts/xxx.ttf`

# 构建应用
npm run tauri build
# 生成：src-tauri/target/release/MarkDeck 或 *.exe 或 *.dmg
```

## 检查清单

### 添加字体
- [ ] 字体文件放入 `public/fonts/`
- [ ] 文件名包含权重标识（-regular、-bold、-400、-700）
- [ ] 运行 `npm run prepare-fonts`
- [ ] 验证字体出现在选择器中

### 开发测试
- [ ] 运行 `npm run dev`
- [ ] 打开浏览器开发工具（F12）
- [ ] 查看网络请求中的 `/fonts/` 路径
- [ ] 验证字体是否加载成功（状态 200）

### Tauri 测试
- [ ] 运行 `npm run tauri dev`
- [ ] 打开浏览器开发工具
- [ ] 查看网络请求中的 `asset://fonts/` 路径
- [ ] 验证字体是否加载成功
- [ ] 测试字体选择功能

### 打包测试
- [ ] 运行 `npm run tauri build`
- [ ] 查找生成的可执行文件
- [ ] 运行应用
- [ ] 验证字体功能正常

## 环境检测代码

```typescript
// 检测是否在 Tauri 应用中运行
const isTauriApp = '__TAURI__' in window

// 获取字体 CSS 路径
const fontsCssPath = isTauriApp 
  ? './generated-fonts-tauri.css'  // 使用 asset://
  : './generated-fonts.css'         // 使用 /fonts/
```

## 文件格式支持

✅ TTF (TrueType)  
✅ OTF (OpenType)  
✅ WOFF (Web Open Font Format)  
✅ WOFF2 (WOFF2)  
✅ TTC (TrueType Collection)  

## 常见问题

**Q: 为什么有两个 CSS 文件？**
A: 开发环境和 Tauri 应用使用不同的资源加载协议。自动切换确保字体在所有环境都能工作。

**Q: Tauri 应用体积会增加多少？**
A: 取决于字体文件大小。每个字体通常 1-5MB。

**Q: 可以在运行时添加字体吗？**
A: 不可以。字体需要在编译时打包到应用中。需要重新构建应用。

**Q: 跨平台字体兼容性？**
A: TTC 和 WOFF2 格式在所有平台上都支持。TTF/OTF 在绝大多数平台上都支持。

**Q: 如何测试字体加载？**
A: 打开浏览器开发工具，查看网络请求。搜索 "asset://" 或 "/fonts/" 确认字体文件是否加载。

## 验收清单

### 实现完成 ✅
- [x] 脚本生成两个 CSS 版本
- [x] 自动路径切换实现
- [x] Tauri 资源配置完成
- [x] TypeScript 编译通过

### 文档完成 ✅
- [x] Tauri 打包指南
- [x] 实现总结更新
- [x] 验收清单创建

### 测试待做 ⏳
- [ ] 开发环境测试（npm run dev）
- [ ] Tauri 应用测试（npm run tauri dev）
- [ ] 应用打包测试（npm run tauri build）
- [ ] 跨平台验证（Windows/macOS/Linux）

## 相关文档

- 📖 [Tauri 打包指南](./Tauri打包指南.md)
- 📋 [验收清单](./Tauri打包验收清单.md)
- 📝 [实现总结](./实现总结.md)
- 📚 [字体自动加载实现](./字体自动加载实现.md)
- 👤 [用户指南](../FONTS.md)

---

**Last Updated**: 2024-12-09  
**Status**: Implementation Complete, Awaiting User Testing
