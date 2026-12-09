import { readdir, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fontDirectory = path.join(root, 'public/fonts')
const tsOutputDirectory = path.join(root, 'src/project/generated')
const tsOutputFile = path.join(tsOutputDirectory, 'fonts.ts')
const cssOutputFile = path.join(root, 'src/generated-fonts.css')
const tauriCssOutputFile = path.join(root, 'src/generated-fonts-tauri.css')

try {
  const files = await readdir(fontDirectory)
  
  // 识别字体文件
  const fontExtensions = ['.ttf', '.otf', '.ttc', '.woff2', '.woff']
  const fontFiles = files.filter(file => 
    fontExtensions.some(ext => file.toLowerCase().endsWith(ext))
  )

  // 建立字体名称映射
  const fontMap = new Map()
  
  for (const file of fontFiles) {
    // 提取字体名称和权重
    let fontName = file
    let fontWeight = 'normal'
    
    if (file.includes('bold') || file.includes('700')) {
      fontWeight = '700'
      fontName = fontName.replace(/[-_]?(bold|700)/i, '')
    } else if (file.includes('regular') || file.includes('400')) {
      fontWeight = '400'
      fontName = fontName.replace(/[-_]?(regular|400)/i, '')
    }
    
    // 移除扩展名
    fontName = fontName.replace(/\.[^.]+$/, '').trim()
    
    if (!fontMap.has(fontName)) {
      fontMap.set(fontName, [])
    }
    fontMap.get(fontName).push({ file, weight: fontWeight })
  }
  
  // 生成字体列表
  const fontsList = Array.from(fontMap.entries()).map(([name, variants]) => {
    // 将文件名转换为显示名称
    let displayName = name
      .split(/[-_]/)
      .map(word => {
        // 特殊处理已知的字体名称
        const lower = word.toLowerCase()
        if (lower === 'msyh') return 'Microsoft YaHei'
        if (lower === 'noto') return 'Noto'
        if (lower === 'sans') return 'Sans'
        if (lower === 'serif') return 'Serif'
        if (lower === 'sc') return 'SC'
        // 其他词首字母大写
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
      })
      .join(' ')
      .trim()
    
    // 特殊情况处理
    if (name.toLowerCase().includes('msyh')) {
      displayName = 'Microsoft YaHei'
    } else if (name.toLowerCase().startsWith('noto-sans') && !name.includes('-sc')) {
      displayName = 'Noto Sans'
    } else if (name.toLowerCase().startsWith('noto-serif')) {
      displayName = 'Noto Serif'
    }
    
    return {
      displayName,
      variants,
    }
  })
  
  // 去重并排序
  const uniqueFonts = Array.from(
    new Map(fontsList.map(f => [f.displayName, f])).values()
  )
  uniqueFonts.sort((a, b) => a.displayName.localeCompare(b.displayName))
  
  // 生成 TypeScript 文件
  const tsContent = `// Auto-generated from public/fonts directory
// Do not edit manually - run 'node scripts/prepare-fonts.mjs' to regenerate

export interface FontOption {
  value: string
  label: string
}

export const availableFonts: FontOption[] = [
  { value: '', label: '默认继承全局字体' },
${uniqueFonts.map(f => `  { value: '${f.displayName}', label: '${f.displayName}' },`).join('\n')}
]

// Font file mapping for @font-face loading
export const fontFileMap: Record<string, { file: string; weight: string }[]> = {
${uniqueFonts.map(f => {
  const variants = f.variants.map(v => `    { file: '${v.file}', weight: '${v.weight}' }`).join(',\n')
  return `  '${f.displayName}': [
${variants}
  ],`
}).join('\n')}
}
`

  // 生成 CSS @font-face 规则
  const fontFormatMap = {
    '.ttf': 'truetype',
    '.otf': 'opentype',
    '.woff': 'woff',
    '.woff2': 'woff2',
    '.ttc': 'truetype-collection'
  }

  // 生成开发版 CSS（使用 /fonts/ 路径）
  let cssContent = '/* Auto-generated @font-face rules for project fonts - Development */\n'
  
  for (const font of uniqueFonts) {
    for (const variant of font.variants) {
      const ext = path.extname(variant.file).toLowerCase()
      const format = fontFormatMap[ext] || 'truetype'
      const weight = variant.weight === 'normal' ? 'normal' : variant.weight
      
      cssContent += `
@font-face {
  font-family: '${font.displayName}';
  src: url('/fonts/${variant.file}') format('${format}');
  font-weight: ${weight};
}
`.trim() + '\n'
    }
  }

  // 生成 Tauri 版 CSS（使用 asset:// 协议）
  let tauriCssContent = '/* Auto-generated @font-face rules for project fonts - Tauri Desktop App */\n'
  
  for (const font of uniqueFonts) {
    for (const variant of font.variants) {
      const ext = path.extname(variant.file).toLowerCase()
      const format = fontFormatMap[ext] || 'truetype'
      const weight = variant.weight === 'normal' ? 'normal' : variant.weight
      
      tauriCssContent += `
@font-face {
  font-family: '${font.displayName}';
  src: url('asset://fonts/${variant.file}') format('${format}');
  font-weight: ${weight};
}
`.trim() + '\n'
    }
  }
  
  // 写入文件
  await mkdir(tsOutputDirectory, { recursive: true })
  await writeFile(tsOutputFile, tsContent, 'utf8')
  await writeFile(cssOutputFile, cssContent, 'utf8')
  await writeFile(tauriCssOutputFile, tauriCssContent, 'utf8')
  
  console.log(`✓ Generated ${uniqueFonts.length} available fonts`)
  console.log(`✓ TypeScript: ${tsOutputFile}`)
  console.log(`✓ CSS (Dev): ${cssOutputFile}`)
  console.log(`✓ CSS (Tauri): ${tauriCssOutputFile}`)
  uniqueFonts.forEach(f => {
    console.log(`  - ${f.displayName} (${f.variants.length} files)`)
  })
} catch (error) {
  console.error('Failed to prepare fonts:', error.message)
  process.exit(1)
}
