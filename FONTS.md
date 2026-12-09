# 字体管理指南

## 快速开始

### 添加字体

1. 将字体文件（.ttf, .otf, .woff, .woff2, .ttc）放入 `public/fonts/` 目录

```bash
# 示例：复制字体文件到项目
cp /path/to/my-font.ttf public/fonts/my-font-regular.ttf
cp /path/to/my-font-bold.ttf public/fonts/my-font-bold.ttf
```

2. 下次运行 `npm run dev` 时，字体会自动被识别和加载

### 使用字体

在主题编辑器中，标题字体和正文字体选项会自动包含新添加的字体。

## 文件命名约定

建议使用以下命名约定以获得最佳结果：

```
字体名-权重.扩展名

示例：
- my-font-regular.ttf（常规体）
- my-font-bold.ttf（粗体）
- microsoft-yahei.ttc
- noto-sans-sc-400.woff2
```

**权重标识符：**
- `regular` 或 `400` - 常规体（font-weight: 400）
- `bold` 或 `700` - 粗体（font-weight: 700）
- 如果未指定，默认为 `normal`

## 支持的字体格式

| 格式 | 文件扩展名 | 用途 | 文件大小 |
|------|-----------|------|---------|
| TrueType | .ttf | 通用字体格式 | 中等 |
| OpenType | .otf | 高级字体格式 | 中等 |
| WOFF | .woff | Web 字体格式 | 较小 |
| WOFF2 | .woff2 | 现代 Web 字体 | 最小 |
| TrueType Collection | .ttc | 多字体包 | 大 |

**推荐用途：**
- **Web 项目**：WOFF2（最小文件体积）
- **跨平台**：TTF（最广泛的兼容性）
- **中文字体**：TTF 或 TTC

## 生成文件

脚本会自动生成以下文件（不需要手动编辑）：

```
src/project/generated/fonts.ts      - 字体列表（TypeScript）
src/generated-fonts.css              - 字体 @font-face 规则
```

这些文件在 `.gitignore` 中被忽略，会在每次构建前自动重新生成。

## 重新生成字体列表

如果需要手动触发字体列表生成：

```bash
npm run prepare-fonts
```

## 检查当前可用字体

查看 `src/project/generated/fonts.ts` 文件可以看到所有已识别的字体：

```typescript
export const availableFonts = [
  { value: '', label: '默认继承全局字体' },
  { value: 'Microsoft YaHei', label: 'Microsoft YaHei' },
  { value: 'Noto Sans', label: 'Noto Sans' },
  // ... 更多字体
]
```

## 常见问题

**Q: 字体文件放入后为什么没有出现？**
A: 确保：
1. 文件在 `public/fonts/` 目录中
2. 文件扩展名被支持
3. 重新运行 `npm run dev` 或 `npm run prepare-fonts`
4. 刷新浏览器

**Q: 字体在浏览器中无法加载？**
A: 检查：
1. 浏览器控制台是否有错误
2. 字体文件是否能通过 `/fonts/filename.ttf` 访问
3. 字体格式是否被浏览器支持

**Q: 可以使用 TTC 文件吗？**
A: 可以，但不是所有字体格式都支持 TTC。如果出现问题，可以分开为单个 TTF 文件。

**Q: 如何删除字体？**
A: 只需从 `public/fonts/` 目录删除字体文件，下次重新生成时会自动移除。

## 更多信息

详细的技术文档请查看 [字体自动加载实现.md](./doc/字体自动加载实现.md)
