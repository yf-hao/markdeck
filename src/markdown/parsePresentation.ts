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
import type { ChapterProgressContext, Presentation, OutlineEntry, Slide } from '../core/model'
import type { ReusableComponent } from '../project/domain/reusableComponent'
import { componentDirectivePlugin, createComponentSanitizeSchema } from './componentDirective'
import { ChapterProgressTracker } from './chapterProgress'
import { formatHeadingNumber, HeadingNumbering, remarkNumberHeadings } from './headingNumbering'

interface MarkdownSlideSource {
  markdown: string
  layout: string
}

interface MarkdownTreeNode {
  type: string
  depth?: number
  children?: MarkdownTreeNode[]
}

type SlideDraft =
  | {
    type: 'title'
    id: string
    title: string
    heading1: string
    chapterProgress: ChapterProgressContext
  }
  | {
    type: 'content'
    id: string
    markdown: string
    layout: string
    headingNumbers: Array<string | undefined>
    heading1: string
    heading2: string[]
    heading3: string[]
    fallbackTitle?: string
    chapterProgress: ChapterProgressContext
  }

function remarkStripBoundHeadings() {
  return (tree: MarkdownTreeNode) => {
    const strip = (node: MarkdownTreeNode) => {
      if (!node.children) return
      node.children = node.children.filter(
        (child) => !(child.type === 'heading' && (child.depth ?? 0) <= 3),
      )
      node.children.forEach(strip)
    }
    strip(tree)
  }
}

function createMarkdownProcessor(
  components: ReadonlyMap<string, ReusableComponent>,
  issues: string[],
  styles: string[],
  instanceCounter: { value: number },
  headingNumbers: readonly (string | undefined)[],
) {
  return unified()
    .use(remarkParse)
    .use(remarkNumberHeadings(headingNumbers))
    .use(remarkStripBoundHeadings)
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

function booleanValue(value: unknown, fallback: boolean, field: string): boolean {
  if (value === undefined) return fallback
  if (typeof value !== 'boolean') {
    throw new Error(`Markdown Front Matter 字段“${field}”必须是布尔值。`)
  }
  return value
}

function formatHeadingTitle(title: string, number?: string): string {
  return number ? `${formatHeadingNumber(number)}${title}` : title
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
    .filter((entry) => entry.depth === 1)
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
    numberedHeadings: booleanValue(metadataValues.numberedHeadings, true, 'numberedHeadings'),
  }

  const markdownSources = splitSlides(parsed.content)
  const totalChapters = markdownSources.reduce((count, sourceSlide) => {
    const tree = unified().use(remarkParse).parse(sourceSlide.markdown)
    return count + tree.children.filter(
      (node) => node.type === 'heading' && node.depth === 1 && toString(node).trim().length > 0,
    ).length
  }, 0)
  const chapterProgress = new ChapterProgressTracker(totalChapters)
  const initialChapterProgress = chapterProgress.snapshot()
  const slideDrafts: SlideDraft[] = []
  const outline: OutlineEntry[] = []
  const componentIssues: string[] = []
  const componentsById = new Map(components.map((component) => [component.id, component]))
  const componentInstanceCounter = { value: 0 }
  const headingNumbering = metadata.numberedHeadings ? new HeadingNumbering() : undefined
  let contentSlideIndex = 0
  let titleSlideIndex = 0
  let headingIndex = 0
  let currentChapterHeading1 = ''

  const appendContentSlide = (
    markdown: string,
    layout: string,
    fallbackTitle?: string,
    heading1 = currentChapterHeading1,
    progress: ChapterProgressContext = chapterProgress.snapshot(),
  ) => {
    const content = markdown.trim()
    if (!content) return

    const slideId = `slide-${++contentSlideIndex}`
    const tree = unified().use(remarkParse).use(remarkDirective).parse(content)
    const headingNumbers: Array<string | undefined> = []
    const heading2: string[] = []
    const heading3: string[] = []
    for (const node of tree.children) {
      if (node.type !== 'heading') continue
      const title = toString(node).trim()
      const number = title ? headingNumbering?.next(node.depth) : undefined
      headingNumbers.push(number)
      if (!title) continue
      const formattedTitle = formatHeadingTitle(title, number)
      if (node.depth === 2) heading2.push(formattedTitle)
      if (node.depth === 3) heading3.push(formattedTitle)
      outline.push({
        id: `heading-${headingIndex++}`,
        title,
        depth: node.depth,
        slideId,
        ...(number ? { number } : {}),
      })
    }
    slideDrafts.push({
      type: 'content',
      id: slideId,
      markdown: content,
      layout,
      headingNumbers,
      heading1,
      heading2,
      heading3,
      fallbackTitle,
      chapterProgress: progress,
    })
  }

  for (const sourceSlide of markdownSources) {
    const tree = unified().use(remarkParse).parse(sourceSlide.markdown)
    const titleHeadings = tree.children.filter(
      (node) => node.type === 'heading' && node.depth === 1,
    )
    if (titleHeadings.length === 0) {
      appendContentSlide(sourceSlide.markdown, sourceSlide.layout, undefined, currentChapterHeading1)
      continue
    }

    let cursor = 0
    let sectionTitle: string | undefined
    for (const node of titleHeadings) {
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start === undefined || end === undefined) {
        throw new Error('无法确定一级标题在 Markdown 中的位置。')
      }

      appendContentSlide(
        sourceSlide.markdown.slice(cursor, start),
        sourceSlide.layout,
        sectionTitle,
        currentChapterHeading1,
      )
      const title = toString(node).trim()
      if (title) {
        sectionTitle = title
        const progress = chapterProgress.enterNextChapter()
        const number = headingNumbering?.next(1)
        currentChapterHeading1 = formatHeadingTitle(title, number)
        const slideId = `section-title-${++titleSlideIndex}`
        slideDrafts.push({
          type: 'title',
          id: slideId,
          title: currentChapterHeading1,
          heading1: currentChapterHeading1,
          chapterProgress: progress,
        })
        outline.push({
          id: `heading-${headingIndex++}`,
          title,
          depth: 1,
          slideId,
          ...(number ? { number } : {}),
        })
      }
      cursor = end
    }
    appendContentSlide(
      sourceSlide.markdown.slice(cursor),
      sourceSlide.layout,
      sectionTitle,
      currentChapterHeading1,
    )
  }

  const contentSlides: Slide[] = []
  let contentPageNumber = 0
  for (const draft of slideDrafts) {
    if (draft.type === 'title') {
      contentSlides.push({
        id: draft.id,
        type: 'title',
        title: draft.title,
        heading1: draft.heading1,
        layout: 'title',
        html: '',
        chapterProgress: draft.chapterProgress,
      })
      continue
    }

    const tree = unified().use(remarkParse).use(remarkGfm).use(remarkDirective).parse(draft.markdown)
    const firstHeading = tree.children.find((node) => node.type === 'heading')
    const pageNumber = ++contentPageNumber
    const title = firstHeading
      ? formatHeadingTitle(toString(firstHeading).trim(), draft.headingNumbers[0])
      : draft.fallbackTitle ?? `第 ${pageNumber} 页`
    const summary = tree.children
      .filter((node) => !['heading', 'thematicBreak', 'code', 'html', 'definition'].includes(node.type))
      .map((node) => toString(node).replace(/\s+/g, ' ').trim())
      .find(Boolean)
    const summaryCharacters = Array.from(summary ?? '')
    const navigationTitle = draft.fallbackTitle
      ?? (summaryCharacters.length > 18
        ? `${summaryCharacters.slice(0, 18).join('')}…`
        : summary || '未命名正文')
    const slideIssues: string[] = []
    const componentStyles: string[] = []
    const processor = createMarkdownProcessor(
      componentsById,
      slideIssues,
      componentStyles,
      componentInstanceCounter,
      draft.headingNumbers,
    )
    const renderedMarkdown = String(await processor.process(draft.markdown))
    const html = componentStyles.length > 0
      ? `${renderedMarkdown}<style>${componentStyles.join('\n')}</style>`
      : renderedMarkdown
    componentIssues.push(...slideIssues)
    contentSlides.push({
      id: draft.id,
      type: 'content',
      title,
      navigationTitle,
      heading1: draft.heading1,
      heading2: draft.heading2.join('\n'),
      heading3: draft.heading3.join('\n'),
      layout: draft.layout,
      html,
      chapterProgress: draft.chapterProgress,
    })
  }

  const slides: Slide[] = []
  if (metadata.title !== '未命名演示' || metadata.author || metadata.subtitle || metadata.department) {
    slides.push({
      id: 'cover',
      type: 'cover',
      title: metadata.title,
      layout: 'cover',
      html: '',
      chapterProgress: initialChapterProgress,
    })
  }
  if (outline.length > 0) {
    slides.push({
      id: 'toc',
      type: 'toc',
      title: '目录',
      layout: 'single',
      html: makeTocHtml(outline),
      chapterProgress: initialChapterProgress,
    })
  }
  slides.push(...contentSlides)

  return { metadata, slides, outline, componentIssues }
}
