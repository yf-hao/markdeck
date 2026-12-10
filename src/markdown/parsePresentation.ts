import { toString } from 'mdast-util-to-string'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import rehypeSanitize from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import remarkDirective from 'remark-directive'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { parseDocument } from 'yaml'
import type { Presentation, OutlineEntry, Slide } from '../core/model'
import type { ReusableComponent } from '../project/domain/reusableComponent'
import { componentDirectivePlugin, createComponentSanitizeSchema } from './componentDirective'

interface MarkdownSlideSource {
  markdown: string
  layout: string
}

function createMarkdownProcessor(
  components: ReadonlyMap<string, ReusableComponent>,
  issues: string[],
  styles: string[],
  instanceCounter: { value: number },
) {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(componentDirectivePlugin, { components, issues, styles, instanceCounter })
    .use(remarkRehype)
    .use(rehypeSanitize, createComponentSanitizeSchema())
    .use(rehypeKatex)
    .use(rehypeHighlight)
    .use(rehypeStringify)
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function parseFrontmatter(source: string): { metadata: Record<string, unknown>; content: string } {
  const frontmatter = source.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
  if (!frontmatter) {
    if (/^\uFEFF?---(?:\s|$)/.test(source)) {
      throw new Error('Markdown Front Matter 缺少结束分隔符。')
    }
    return { metadata: {}, content: source }
  }

  const document = parseDocument(frontmatter[1] ?? '')
  if (document.errors.length > 0) {
    throw new Error(`Markdown Front Matter 无效：${document.errors.map((error) => error.message).join('; ')}`)
  }

  const data: unknown = document.toJS()
  if (data === null || data === undefined) {
    return { metadata: {}, content: source.slice(frontmatter[0].length) }
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Markdown Front Matter 必须是 YAML 对象。')
  }

  return {
    metadata: data as Record<string, unknown>,
    content: source.slice(frontmatter[0].length),
  }
}

function splitSlides(markdown: string): MarkdownSlideSource[] {
  const marker = /^[ \t]*<!--[ \t]*slide(?:[ \t]*:[ \t]*|[ \t]+)?([^>]*)-->[ \t]*$/gm
  const matches = [...markdown.matchAll(marker)]

  if (matches.length === 0) {
    return [{ markdown, layout: 'single' }]
  }

  const slides: MarkdownSlideSource[] = []
  const firstMarkerIndex = matches[0].index ?? 0
  const leadingContent = markdown.slice(0, firstMarkerIndex).trim()
  if (leadingContent) {
    slides.push({ markdown: leadingContent, layout: 'single' })
  }

  matches.forEach((match, index) => {
    const start = (match.index ?? 0) + match[0].length
    const end = matches[index + 1]?.index ?? markdown.length
    const options = match[1] ?? ''
    const layout = options.match(/(?:^|\s)layout=([^\s]+)/)?.[1] ?? 'single'
    const content = markdown.slice(start, end).trim()
    if (content) slides.push({ markdown: content, layout })
  })

  return slides
}

function buildOutline(markdownSlides: Array<{ markdown: string; slideId: string }>): OutlineEntry[] {
  const outline: OutlineEntry[] = []
  let headingIndex = 0

  for (const slide of markdownSlides) {
    const tree = unified().use(remarkParse).use(remarkDirective).parse(slide.markdown)
    for (const node of tree.children) {
      if (node.type !== 'heading') continue
      const title = toString(node).trim()
      if (!title) continue
      outline.push({
        id: `heading-${headingIndex++}`,
        title,
        depth: node.depth,
        slideId: slide.slideId,
      })
    }
  }

  return outline
}

function makeTocHtml(outline: OutlineEntry[]): string {
  const escapeHtml = (text: string) =>
    text.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }
      return entities[character] ?? character
    })
  const items = outline
    .map(
      (entry) =>
        `<li class="toc-level-${entry.depth}"><button type="button" data-slide="${entry.slideId}">${escapeHtml(entry.title)}</button></li>`,
    )
    .join('')
  return `<ol class="toc-list">${items}</ol>`
}

export async function parsePresentation(
  source: string,
  components: ReusableComponent[] = [],
): Promise<Presentation> {
  const parsed = parseFrontmatter(source)
  const metadataValues = parsed.metadata
  const metadata = {
    title: stringValue(metadataValues.title) ?? '未命名演示',
    subtitle: stringValue(metadataValues.subtitle),
    author: stringValue(metadataValues.author),
    department: stringValue(metadataValues.department),
    theme: stringValue(metadataValues.theme) ?? 'classroom',
  }

  const markdownSources = splitSlides(parsed.content)
  const contentSlides: Slide[] = []
  const componentIssues: string[] = []
  const componentsById = new Map(components.map((component) => [component.id, component]))
  const componentInstanceCounter = { value: 0 }

  for (const [index, sourceSlide] of markdownSources.entries()) {
    const tree = unified().use(remarkParse).parse(sourceSlide.markdown)
    const firstHeading = tree.children.find((node) => node.type === 'heading')
    const title = firstHeading ? toString(firstHeading).trim() : `第 ${index + 1} 页`
    const slideIssues: string[] = []
    const componentStyles: string[] = []
    const processor = createMarkdownProcessor(
      componentsById,
      slideIssues,
      componentStyles,
      componentInstanceCounter,
    )
    const renderedMarkdown = String(await processor.process(sourceSlide.markdown))
    const html = componentStyles.length > 0
      ? `${renderedMarkdown}<style>${componentStyles.join('\n')}</style>`
      : renderedMarkdown
    componentIssues.push(...slideIssues)
    contentSlides.push({
      id: `slide-${index + 1}`,
      type: 'content',
      title,
      layout: sourceSlide.layout,
      html,
    })
  }

  const outline = buildOutline(
    markdownSources.map((sourceSlide, index) => ({
      markdown: sourceSlide.markdown,
      slideId: `slide-${index + 1}`,
    })),
  )

  const slides: Slide[] = []
  if (metadata.title !== '未命名演示' || metadata.author || metadata.subtitle || metadata.department) {
    slides.push({
      id: 'cover',
      type: 'cover',
      title: metadata.title,
      layout: 'cover',
      html: '',
    })
  }
  if (outline.length > 0) {
    slides.push({
      id: 'toc',
      type: 'toc',
      title: '目录',
      layout: 'single',
      html: makeTocHtml(outline),
    })
  }
  slides.push(...contentSlides)

  return { metadata, slides, outline, componentIssues }
}
