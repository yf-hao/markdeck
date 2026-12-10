export type SlideType = 'cover' | 'toc' | 'content'

export interface PresentationMetadata {
  title: string
  subtitle?: string
  author?: string
  department?: string
  theme: string
}

export interface OutlineEntry {
  id: string
  title: string
  depth: number
  slideId: string
}

export interface Slide {
  id: string
  type: SlideType
  title: string
  layout: string
  html: string
}

export interface Presentation {
  metadata: PresentationMetadata
  slides: Slide[]
  outline: OutlineEntry[]
  componentIssues?: string[]
}
