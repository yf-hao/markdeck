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
import type {
  ChapterProgressContext,
  ContentBlock,
  ContentBlockKind,
  Presentation,
  OutlineEntry,
  Slide,
} from '../core/model'
import type { ReusableComponent } from '../project/domain/reusableComponent'
import { componentDirectivePlugin, createComponentSanitizeSchema } from './componentDirective'
import { ChapterProgressTracker } from './chapterProgress'
import { formatHeadingNumber, HeadingNumbering, remarkNumberHeadings } from './headingNumbering'
import { contentAnchorCommentPattern, isContentAnchorId } from './contentBlocks'
import { getSlideAnchorId } from './slideAnchors'

interface MarkdownSlideSource {
  markdown: string
  layout: string
  sourceOffset: number
}

interface MarkdownTreeNode {
  type: string
  name?: string
  value?: string
  depth?: number
  children?: MarkdownTreeNode[]
  position?: {
    start: { offset?: number }
    end: { offset?: number }
  }
  data?: object
  tagName?: string
  properties?: Record<string, unknown>
}

type SlideDraft =
  | {
    type: 'title'
    id: string
    title: string
    heading1: string
    chapterProgress: ChapterProgressContext
    sourceRange: { start: number; end: number }
  }
  | {
    type: 'content'
    id: string
    markdown: string
    sourceOffset: number
    layout: string
    headingNumbers: Array<string | undefined>
    heading1: string
    heading2: string[]
    heading3: string[]
    fallbackTitle?: string
    chapterProgress: ChapterProgressContext
    sourceRange: { start: number; end: number }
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

function remarkStripContentAnchorComments() {
  return (tree: MarkdownTreeNode) => {
    const strip = (node: MarkdownTreeNode) => {
      if (!node.children) return
      const retainedChildren: MarkdownTreeNode[] = []
      for (const child of node.children) {
        if (child.type === 'html' && (
          child.value?.includes('markdeck:element')
          || child.value?.includes('markdeck:slide-id')
        )) {
          const text = child.value.replace(
            /<!--\s*markdeck:(?:element\b[\s\S]*?|slide-id\b[\s\S]*?)-->/g,
            '',
          )
          if (text.trim()) {
            retainedChildren.push({ type: 'text', value: text, position: child.position })
          }
          continue
        }
        strip(child)
        retainedChildren.push(child)
      }
      node.children = retainedChildren
    }
    strip(tree)
  }
}

function getTreeText(node: MarkdownTreeNode): string {
  if (node.type === 'text') return node.value ?? ''
  return node.children?.map(getTreeText).join('') ?? ''
}

function splitTreeNodeByLines(node: MarkdownTreeNode): MarkdownTreeNode[][] {
  if (node.type === 'text') {
    return (node.value ?? '').split('\n').map((value) => (
      value ? [{ ...node, value }] : []
    ))
  }
  if (!node.children) return [[node]]

  const childLines: MarkdownTreeNode[][] = [[]]
  for (const child of node.children) {
    const splitChild = splitTreeNodeByLines(child)
    childLines[childLines.length - 1]?.push(...(splitChild[0] ?? []))
    for (const line of splitChild.slice(1)) childLines.push(line)
  }
  return childLines.map((children) => [{ ...node, children }])
}

function rehypeNumberCodeLines() {
  return (tree: MarkdownTreeNode) => {
    const visit = (node: MarkdownTreeNode) => {
      if (node.type === 'element' && node.tagName === 'pre') {
        const code = node.children?.find(
          (child) => child.type === 'element' && child.tagName === 'code',
        )
        if (code?.children) {
          const hasTrailingNewline = getTreeText(code).endsWith('\n')
          const lines: MarkdownTreeNode[][] = [[]]
          for (const child of code.children) {
            const splitChild = splitTreeNodeByLines(child)
            lines[lines.length - 1]?.push(...(splitChild[0] ?? []))
            for (const line of splitChild.slice(1)) lines.push(line)
          }
          if (hasTrailingNewline && lines.length > 1 && lines.at(-1)?.length === 0) {
            lines.pop()
          }
          code.children = lines.map((children, index) => ({
            type: 'element',
            tagName: 'span',
            properties: { className: ['code-line'], 'data-line-number': index + 1 },
            children,
          }))
        }
      }
      node.children?.forEach(visit)
    }
    visit(tree)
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
    .use(remarkStripContentAnchorComments)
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
    .use(rehypeNumberCodeLines)
    .use(rehypeStringify)
}

type RenderedHtmlRoot = Parameters<ReturnType<typeof createMarkdownProcessor>['stringify']>[0]
type RenderedHtmlNode = RenderedHtmlRoot['children'][number]

function getNodeRange(node: MarkdownTreeNode): { start: number; end: number } {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (start === undefined || end === undefined) {
    throw new Error('无法确定内容块在 Markdown 中的位置。')
  }
  return { start, end }
}

function getContentBlockKind(node: MarkdownTreeNode): ContentBlockKind | undefined {
  switch (node.type) {
    case 'heading':
      return (node.depth ?? 0) > 3 ? 'heading' : undefined
    case 'paragraph':
      return node.children?.length === 1 && node.children[0]?.type === 'image'
        ? 'image'
        : 'paragraph'
    case 'listItem':
      return 'list-item'
    case 'code':
      return 'code'
    case 'math':
      return 'math'
    case 'table':
      return 'table'
    case 'image':
      return 'image'
    case 'containerDirective':
      return node.name === 'component' ? 'component' : undefined
    default:
      return undefined
  }
}

function collectContentBlocks(
  markdown: string,
  sourceOffset: number,
  duplicateAnchorIds: ReadonlySet<string>,
  issues: string[],
): { blocks: ContentBlock[]; localStartById: Map<string, number> } {
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .parse(markdown)
  const anchorByLocalStart = new Map<number, string>()
  const ambiguousAnchorStarts = new Set<number>()
  const idsInSlide = new Set<string>()
  const reportedIssues = new Set<string>()

  const report = (message: string) => {
    if (reportedIssues.has(message)) return
    reportedIssues.add(message)
    issues.push(message)
  }

  const addAnchor = (target: MarkdownTreeNode, rawId: string) => {
    const range = getNodeRange(target)
    if (ambiguousAnchorStarts.has(range.start)) return
    if (anchorByLocalStart.has(range.start)) {
      anchorByLocalStart.delete(range.start)
      ambiguousAnchorStarts.add(range.start)
      report('一个内容块存在多个锚点，相关锚点未绑定。')
      return
    }
    if (!isContentAnchorId(rawId)) {
      report(`内容锚点“${rawId}”不是有效 UUID。`)
      return
    }
    if (duplicateAnchorIds.has(rawId)) {
      report(`内容锚点“${rawId}”重复，相关动效目标未绑定。`)
      return
    }
    if (idsInSlide.has(rawId)) {
      report(`内容锚点“${rawId}”重复，相关动效目标未绑定。`)
      anchorByLocalStart.delete(range.start)
      return
    }
    idsInSlide.add(rawId)
    anchorByLocalStart.set(range.start, rawId)
  }

  const visitForAnchors = (
    node: MarkdownTreeNode,
    listItemContext?: MarkdownTreeNode,
  ): void => {
    const pendingAnchors: string[] = []
    const children = node.children
    if (!children) return

    const retainedChildren: MarkdownTreeNode[] = []
    for (const child of children) {
      const anchorMatch = child.type === 'html'
        ? child.value?.match(contentAnchorCommentPattern)
        : undefined
      const looksLikeAnchor = child.type === 'html'
        && child.value?.includes('markdeck:element')

      if (anchorMatch) {
        const anchorId = anchorMatch[1] ?? ''
        if (listItemContext) {
          addAnchor(listItemContext, anchorId)
        } else {
          pendingAnchors.push(anchorId)
        }
        const remainingText = (child.value ?? '').replace(anchorMatch[0], '')
        if (remainingText.trim()) {
          retainedChildren.push({
            type: 'text',
            value: remainingText,
            position: child.position,
          })
        }
        continue
      }

      if (looksLikeAnchor) {
        report('内容锚点格式无效。')
        if (listItemContext) {
          const range = getNodeRange(listItemContext)
          anchorByLocalStart.delete(range.start)
          ambiguousAnchorStarts.add(range.start)
        } else {
          pendingAnchors.length = 0
        }
        const remainingText = (child.value ?? '').replace(
          /<!--\s*markdeck:element\b[\s\S]*?-->/g,
          '',
        )
        if (remainingText.trim()) {
          retainedChildren.push({
            type: 'text',
            value: remainingText,
            position: child.position,
          })
        }
        continue
      }

      if (pendingAnchors.length > 0) {
        if (pendingAnchors.length > 1) {
          report('一个内容块前存在多个连续锚点，相关锚点未绑定。')
        } else if (getContentBlockKind(child)) {
          addAnchor(child, pendingAnchors[0] ?? '')
        } else {
          report('内容锚点未紧邻可动画内容块，未绑定。')
        }
        pendingAnchors.length = 0
      }

      const nextListItemContext = child.type === 'listItem' ? child : listItemContext
      visitForAnchors(child, nextListItemContext)
      retainedChildren.push(child)
    }
    node.children = retainedChildren
    if (pendingAnchors.length > 0) report('文档末尾存在未绑定的内容锚点。')
  }

  visitForAnchors(tree)

  const blocks: ContentBlock[] = []
  const localStartById = new Map<string, number>()
  const visitForBlocks = (node: MarkdownTreeNode, insideListItem = false): void => {
    const kind = getContentBlockKind(node)
    const isListItem = node.type === 'listItem'
    if (kind && !(insideListItem && kind !== 'list-item')) {
      const localRange = getNodeRange(node)
      const sourceRange = {
        start: sourceOffset + localRange.start,
        end: sourceOffset + localRange.end,
      }
      const sourceAnchor = anchorByLocalStart.get(localRange.start)
      const id = sourceAnchor ?? `source-${sourceRange.start}`
      blocks.push({
        id,
        kind,
        html: '',
        sourceRange,
        ...(sourceAnchor ? { sourceAnchor } : {}),
      })
      localStartById.set(id, localRange.start)
    }
    if (!kind || isListItem || node.type === 'containerDirective') {
      for (const child of node.children ?? []) {
        visitForBlocks(child, insideListItem || isListItem)
      }
    }
  }
  visitForBlocks(tree)

  return { blocks, localStartById }
}

function countDuplicateAnchorIds(slides: readonly MarkdownSlideSource[]): Set<string> {
  const counts = new Map<string, number>()
  const marker = /<!--\s*markdeck:element\s+id="([^"]+)"\s*-->/g
  const visit = (node: MarkdownTreeNode) => {
    if (node.type === 'html' && node.value) {
      for (const match of node.value.matchAll(marker)) {
        const id = match[1]
        if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
      }
    }
    node.children?.forEach(visit)
  }
  for (const slide of slides) {
    const tree = unified().use(remarkParse).use(remarkGfm).use(remarkDirective).parse(slide.markdown)
    visit(tree)
  }
  return new Set([...counts].filter(([, count]) => count > 1).map(([id]) => id))
}

function annotateAndRenderContentBlocks(
  renderedTree: RenderedHtmlRoot,
  blocks: ContentBlock[],
  localStartById: ReadonlyMap<string, number>,
  processor: ReturnType<typeof createMarkdownProcessor>,
): { html: string; blocks: ContentBlock[] } {
  const mathBlocks = blocks.filter((block) => block.kind === 'math')
  let renderedMathIndex = 0
  const blocksByStart = new Map(
    blocks.reduce((result, block) => {
      const start = localStartById.get(block.id)
      if (start === undefined) return result
      const atStart = result.get(start) ?? []
      atStart.push(block)
      result.set(start, atStart)
      return result
    }, new Map<number, ContentBlock[]>()),
  )
  const renderedNodes = new Map<string, RenderedHtmlNode>()
  const visit = (node: RenderedHtmlRoot | RenderedHtmlNode) => {
    const localStart = node.position?.start.offset
    if (node.type === 'element') {
      const rawClassNames = node.properties?.className as string | string[] | undefined
      const classNames = Array.isArray(rawClassNames)
        ? rawClassNames
        : typeof rawClassNames === 'string'
          ? rawClassNames.split(/\s+/)
          : []
      const isRenderedMath = classNames.includes('katex-display')
      const renderedMathBlock = isRenderedMath ? mathBlocks[renderedMathIndex++] : undefined
      const positionedBlock = localStart === undefined
        ? undefined
        : blocksByStart.get(localStart)?.find((candidate) => {
        if (candidate.kind === 'heading') return /^h[4-6]$/.test(node.tagName ?? '')
        const expectedTag = {
          paragraph: 'p',
          'list-item': 'li',
          code: 'pre',
          math: 'pre',
          table: 'table',
          image: 'p',
          component: 'div',
        }[candidate.kind]
        return node.tagName === expectedTag
      })
      const block = renderedMathBlock ?? positionedBlock
      if (block) {
        node.properties = {
          ...(node.properties ?? {}),
          dataMarkdeckId: block.id,
        }
        renderedNodes.set(block.id, node)
      }
    }
    if ('children' in node) node.children.forEach(visit)
  }
  visit(renderedTree)

  const outputBlocks = blocks.map((block) => {
    const node = renderedNodes.get(block.id)
    if (!node) return block
    const html = String(processor.stringify({ type: 'root', children: [node] }))
    return { ...block, html }
  })
  return { html: String(processor.stringify(renderedTree)), blocks: outputBlocks }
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

function parseFrontmatter(source: string): {
  metadata: Record<string, unknown>
  content: string
  sourceOffset: number
} {
  const frontmatter = source.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
  if (!frontmatter) {
    if (/^\uFEFF?---(?:\s|$)/.test(source)) {
      throw new Error('Markdown Front Matter 缺少结束分隔符。')
    }
    return { metadata: {}, content: source, sourceOffset: 0 }
  }

  const document = parseDocument(frontmatter[1] ?? '')
  if (document.errors.length > 0) {
    throw new Error(`Markdown Front Matter 无效：${document.errors.map((error) => error.message).join('; ')}`)
  }

  const data: unknown = document.toJS()
  if (data === null || data === undefined) {
    return {
      metadata: {},
      content: source.slice(frontmatter[0].length),
      sourceOffset: frontmatter[0].length,
    }
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Markdown Front Matter 必须是 YAML 对象。')
  }

  return {
    metadata: data as Record<string, unknown>,
    content: source.slice(frontmatter[0].length),
    sourceOffset: frontmatter[0].length,
  }
}

function trimSourceRange(source: string, start: number, end: number): MarkdownSlideSource | undefined {
  const raw = source.slice(start, end)
  const leading = raw.length - raw.trimStart().length
  const trailingEnd = raw.trimEnd().length
  if (leading >= trailingEnd) return undefined
  return {
    markdown: raw.slice(leading, trailingEnd),
    layout: 'single',
    sourceOffset: start + leading,
  }
}

function splitSlides(markdown: string, sourceOffset: number): MarkdownSlideSource[] {
  const marker = /^[ \t]*<!--[ \t]*slide(?:[ \t]*:[ \t]*|[ \t]+)?([^>]*)-->[ \t]*$/
  const matches: Array<{ index: number; end: number; options: string }> = []
  let fence: { character: '`' | '~'; length: number } | undefined
  const lines = /([^\r\n]*)(\r\n|\n|\r|$)/g
  for (const lineMatch of markdown.matchAll(lines)) {
    const line = lineMatch[1] ?? ''
    const index = lineMatch.index ?? 0
    const openingFence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      const closingFence = /^ {0,3}(`+|~+)[ \t]*$/.exec(line)
      if (
        closingFence
        && closingFence[1]?.[0] === fence.character
        && closingFence[1].length >= fence.length
      ) {
        fence = undefined
      }
    } else if (
      openingFence
      && openingFence[1]
      && !(openingFence[1][0] === '`' && openingFence[2]?.includes('`'))
    ) {
      fence = { character: openingFence[1][0] as '`' | '~', length: openingFence[1].length }
    } else {
      const match = marker.exec(line)
      if (match) {
        matches.push({ index, end: index + line.length, options: match[1] ?? '' })
      }
    }
    if (lineMatch[0] === '') break
  }

  if (matches.length === 0) {
    const trimmed = trimSourceRange(markdown, 0, markdown.length)
    return trimmed ? [{ ...trimmed, sourceOffset: trimmed.sourceOffset + sourceOffset }] : []
  }

  const slides: MarkdownSlideSource[] = []
  const firstMarkerIndex = matches[0]?.index ?? 0
  const leadingContent = trimSourceRange(markdown, 0, firstMarkerIndex)
  if (leadingContent) {
    slides.push({ ...leadingContent, sourceOffset: leadingContent.sourceOffset + sourceOffset })
  }

  matches.forEach((match, index) => {
    const start = match.end
    const end = matches[index + 1]?.index ?? markdown.length
    const options = match.options
    const layout = options.match(/(?:^|\s)layout=([^\s]+)/)?.[1] ?? 'single'
    const content = trimSourceRange(markdown, start, end)
    if (content) slides.push({
      ...content,
      layout,
      sourceOffset: content.sourceOffset + sourceOffset,
    })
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

  const markdownSources = splitSlides(parsed.content, parsed.sourceOffset)
  const duplicateAnchorIds = countDuplicateAnchorIds(markdownSources)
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
  const contentIssues: string[] = []
  const componentsById = new Map(components.map((component) => [component.id, component]))
  const componentInstanceCounter = { value: 0 }
  const headingNumbering = metadata.numberedHeadings ? new HeadingNumbering() : undefined
  let contentSlideIndex = 0
  let titleSlideIndex = 0
  let headingIndex = 0
  let currentChapterHeading1 = ''
  const registeredSlideIds = new Set<string>()
  const claimSlideId = (candidate: string, fallback: string): string => {
    if (registeredSlideIds.has(candidate)) {
      contentIssues.push(`页面锚点“${candidate}”重复，已使用临时页面 ID。`)
      registeredSlideIds.add(fallback)
      return fallback
    }
    registeredSlideIds.add(candidate)
    return candidate
  }

  const appendContentSlide = (
    markdown: string,
    layout: string,
    sourceOffset: number,
    fallbackTitle?: string,
    heading1 = currentChapterHeading1,
    progress: ChapterProgressContext = chapterProgress.snapshot(),
  ) => {
    const leading = markdown.length - markdown.trimStart().length
    const content = markdown.trim()
    const anchorBelongsToFollowingTitle = /<!--\s*markdeck:slide-id\b[\s\S]*?-->\s*$/.test(content)
    const visibleContent = content
      .replace(/<!--\s*markdeck:slide-id\b[\s\S]*?-->/g, '')
      .trim()
    if (!visibleContent) return

    const generatedSlideId = `slide-${++contentSlideIndex}`
    const requestedSlideId = anchorBelongsToFollowingTitle
      ? generatedSlideId
      : getSlideAnchorId(content) ?? generatedSlideId
    const slideId = claimSlideId(requestedSlideId, generatedSlideId)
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
      sourceOffset: sourceOffset + leading,
      layout,
      headingNumbers,
      heading1,
      heading2,
      heading3,
      fallbackTitle,
      chapterProgress: progress,
      sourceRange: {
        start: sourceOffset + leading,
        end: sourceOffset + leading + content.length,
      },
    })
  }

  for (const sourceSlide of markdownSources) {
    const tree = unified().use(remarkParse).parse(sourceSlide.markdown)
    const titleHeadings = tree.children.filter(
      (node) => node.type === 'heading' && node.depth === 1,
    )
    if (titleHeadings.length === 0) {
      appendContentSlide(
        sourceSlide.markdown,
        sourceSlide.layout,
        sourceSlide.sourceOffset,
        undefined,
        currentChapterHeading1,
      )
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
        sourceSlide.sourceOffset + cursor,
        sectionTitle,
        currentChapterHeading1,
      )
      const title = toString(node).trim()
      if (title) {
        sectionTitle = title
        const progress = chapterProgress.enterNextChapter()
        const number = headingNumbering?.next(1)
        currentChapterHeading1 = formatHeadingTitle(title, number)
        const generatedSlideId = `section-title-${++titleSlideIndex}`
        const slideId = claimSlideId(
          getSlideAnchorId(sourceSlide.markdown.slice(cursor, start)) ?? generatedSlideId,
          generatedSlideId,
        )
        slideDrafts.push({
          type: 'title',
          id: slideId,
          title: currentChapterHeading1,
          heading1: currentChapterHeading1,
          chapterProgress: progress,
          sourceRange: {
            start: sourceSlide.sourceOffset + start,
            end: sourceSlide.sourceOffset + end,
          },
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
      sourceSlide.sourceOffset + cursor,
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
        sourceRange: draft.sourceRange,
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
    const { blocks, localStartById } = collectContentBlocks(
      draft.markdown,
      draft.sourceOffset,
      duplicateAnchorIds,
      contentIssues,
    )
    const renderSourceTree = processor.parse(draft.markdown)
    const renderedTree = await processor.run(renderSourceTree)
    const rendered = annotateAndRenderContentBlocks(
      renderedTree,
      blocks,
      localStartById,
      processor,
    )
    const renderedMarkdown = rendered.html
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
      contentBlocks: rendered.blocks,
      chapterProgress: draft.chapterProgress,
      sourceRange: draft.sourceRange,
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

  return { metadata, slides, outline, componentIssues, contentIssues }
}
