import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fontDirectory = path.join(root, 'node_modules/katex/dist/fonts')
const outputDirectory = path.join(root, 'public/generated')
const outputFile = path.join(outputDirectory, 'export-assets.json')

const files = (await readdir(fontDirectory)).filter((file) => file.endsWith('.woff2'))
const fonts = Object.fromEntries(
  await Promise.all(
    files.map(async (file) => {
      const contents = await readFile(path.join(fontDirectory, file))
      return [file, `data:font/woff2;base64,${contents.toString('base64')}`]
    }),
  ),
)
const katexCss = await readFile(path.join(root, 'node_modules/katex/dist/katex.min.css'), 'utf8')
const highlightCss = await readFile(
  path.join(root, 'node_modules/highlight.js/styles/github.css'),
  'utf8',
)

await mkdir(outputDirectory, { recursive: true })
await writeFile(outputFile, JSON.stringify({ fonts, katexCss, highlightCss }))
console.log(`Prepared ${files.length} KaTeX fonts and renderer styles for offline HTML export.`)
