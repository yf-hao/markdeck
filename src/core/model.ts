export type SlideType = 'cover' | 'toc' | 'title' | 'content'

export interface PresentationMetadata {
  title: string
  subtitle?: string
  author?: string
  department?: string
  theme: string
  numberedHeadings: boolean
}

export interface OutlineEntry {
  id: string
  title: string
  depth: number
  slideId: string
  number?: string
}

export interface ChapterProgressContext {
  totalChapters: number
  currentChapter: number
}

export type ContentBlockKind =
  | 'heading'
  | 'paragraph'
  | 'list-item'
  | 'code'
  | 'math'
  | 'table'
  | 'image'
  | 'component'

export interface ContentBlock {
  id: string
  kind: ContentBlockKind
  html: string
  sourceRange: { start: number; end: number }
  sourceAnchor?: string
}

export interface Slide {
  id: string
  type: SlideType
  title: string
  navigationTitle?: string
  heading1?: string
  heading2?: string
  heading3?: string
  layout: string
  html: string
  contentBlocks?: ContentBlock[]
  chapterProgress?: ChapterProgressContext
  sourceRange?: { start: number; end: number }
}

export interface Presentation {
  metadata: PresentationMetadata
  slides: Slide[]
  outline: OutlineEntry[]
  componentIssues?: string[]
  contentIssues?: string[]
}
