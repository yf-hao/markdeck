import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { ContentBlock, Presentation, Slide } from '../core/model'
import {
  defaultTheme,
  getThemeStyle,
  type PresentationTheme,
  type ThemeElement,
  type ThemeLayout,
} from '../project/domain/theme'
import {
  shapeComponentHasOverflow,
  type ReusableComponent,
} from '../project/domain/reusableComponent'
import {
  moveContentBlockPosition,
  resizeCodeBlockPosition,
  type ContentBlockPosition,
  type MotionDecoration,
} from '../project/domain/motion'
import type { ShapeGraphicInstance } from '../project/domain/shapeGraphic'
import { getLineEndpoints, getLineGeometryAfterEndpointDrag } from '../project/domain/lineGeometry'
import { getBackgroundImageStyle } from './backgroundImageStyle'
import { ChapterProgressBar } from './ChapterProgressBar'
import { getMarqueeSelection, type MarqueeBounds } from './marqueeSelection'
import {
  lineOperationBoxHandles,
  rectangleOperationBoxHandles,
  SelectionOperationBox,
  type OperationBoxHandleDirection,
} from './SelectionOperationBox'
import { renderComponentStyles } from './components/componentRenderer'
import { renderShapeComponentDecoration } from './components/shapeComponentRenderer'
import { toCanvasLength } from './components/canvasUnits'
import { ShapeGraphicInstanceLayer } from './ShapeGraphicInstanceLayer'

interface SlideViewProps {
  slide: Slide
  presentation: Presentation
  theme?: PresentationTheme
  assets?: Record<string, string>
  components?: ReusableComponent[]
  listFontSizeMode?: 'component' | 'theme'
  shapeEditorComponentId?: string
  shapeEditorOverlay?: ReactNode
  shapeEditorPreviewOffset?: { x: number; y: number }
  onNavigate?: (slideId: string) => void
  selectedContentBlockId?: string | null
  selectedContentBlockIds?: ReadonlySet<string>
  contentBlockDecorations?: Readonly<Record<string, MotionDecoration>>
  contentBlockPositions?: Readonly<Record<string, ContentBlockPosition>>
  shapeGraphicInstances?: readonly ShapeGraphicInstance[]
  selectedShapeGraphicInstanceId?: string | null
  interactiveShapeGraphics?: boolean
  onSelectShapeGraphicInstance?: (instanceId: string | null) => void
  onUpdateShapeGraphicInstance?: (instance: ShapeGraphicInstance) => void
  onUpdateContentDecoration?: (blockId: string, decoration: MotionDecoration) => void
  onUpdateContentBlockPosition?: (blockId: string, position: ContentBlockPosition) => void
  onUpdateContentBlockPositions?: (
    positions: Readonly<Record<string, ContentBlockPosition>>,
  ) => void
  onClearContentSelection?: () => void
  onEditContentDecoration?: (blockId: string) => void
  onSelectContentBlock?: (block: ContentBlock, additive: boolean) => void
  onEditContentBlock?: (block: ContentBlock) => void
  selectedElementId?: string
  selectedElementIds?: Set<string>
  onSelectElement?: (elementId: string | null) => void
  onSelectElements?: (elementIds: Set<string>) => void
  onMoveElement?: (elementId: string, x: number, y: number) => void
  onMoveElements?: (updates: Array<{ id: string; x: number; y: number }>) => void
  onResizeElement?: (elementId: string, updates: Partial<ThemeElement>) => void
  onDuplicateElement?: (elementId: string) => void
  onInteractionStart?: () => void
  onInteractionEnd?: () => void
  interactive?: boolean
}

type ResizeDirection = Exclude<OperationBoxHandleDirection, 'start' | 'end'>
type LineEndpoint = Extract<OperationBoxHandleDirection, 'start' | 'end'>
type HandleDirection = OperationBoxHandleDirection

interface LineSvgEndpoints {
  x1: number
  y1: number
  x2: number
  y2: number
}

interface LayoutInteraction {
  pointerId: number
  startX: number
  startY: number
  bounds: DOMRect
  original: { x: number; y: number; width: number; height: number }
  isDuplicate: boolean
  mode:
    | { type: 'move' }
    | { type: 'resize'; direction: ResizeDirection }
    | {
      type: 'line-endpoint'
      endpoint: LineEndpoint
      fixedPoint: { x: number; y: number }
      pointerOffset: { x: number; y: number }
    }
  selectedElements?: Set<string>
  originalPositions?: Map<string, { x: number; y: number }>
}

interface MarqueeInteraction {
  pointerId: number
  bounds: DOMRect
  startClientX: number
  startClientY: number
  start: { x: number; y: number }
  current: { x: number; y: number }
  moved: boolean
  additive: boolean
  initialSelection: Set<string>
}

interface ContentDecorationInteraction {
  pointerId: number
  blockId: string
  mode: 'move' | 'resize'
  startX: number
  startY: number
  parentBounds: DOMRect
  original: MotionDecoration
  moved: boolean
}

interface ContentBlockPositionInteraction {
  pointerId: number
  blockIds: string[]
  mode: 'move' | 'resize-code'
  startX: number
  startY: number
  parentBounds: DOMRect
  slideHeight: number
  initialBlockHeightPercent?: number
  originalPositions: Record<string, ContentBlockPosition>
  moved: boolean
}

interface SelectionMarquee {
  left: number
  top: number
  width: number
  height: number
}

function getSlideLayout(slide: Slide, theme: PresentationTheme): ThemeLayout {
  if (slide.type === 'cover') {
    return theme.layouts[theme.layoutDefaults.cover] ?? theme.layouts.cover
  }
  if (slide.type === 'toc') {
    return theme.layouts[theme.layoutDefaults.toc] ?? theme.layouts.toc
  }
  if (slide.type === 'title') {
    return theme.layouts[theme.layoutDefaults.title] ?? theme.layouts.title
  }
  const preferred = theme.layouts[slide.layout]
  if (preferred) return preferred
  return theme.layouts[theme.layoutDefaults.content] ?? theme.layouts.content
    ?? Object.values(theme.layouts)[0]
    ?? defaultTheme.layouts.content
}

function getBindingValue(
  element: Extract<ThemeElement, { type: 'shape' }>,
  slide: Slide,
  presentation: Presentation,
): string {
  switch (element.binding) {
    case 'presentation.title':
      return presentation.metadata.title
    case 'presentation.subtitle':
      return presentation.metadata.subtitle ?? ''
    case 'presentation.author':
      return presentation.metadata.author ?? ''
    case 'presentation.department':
      return presentation.metadata.department ?? ''
    case 'slide.title':
      return slide.title
    case 'slide.heading1':
      return slide.heading1 ?? ''
    case 'slide.heading2':
      return slide.heading2?.trim() ? slide.heading2 : slide.heading1 ?? ''
    case 'slide.heading3':
      return slide.heading3 ?? ''
    case 'slide.body':
      return slide.html
    case 'toc.items':
      return slide.html
    case 'literal':
      return element.text
  }
}

function colorWithOpacity(color: string, opacity = 100): string {
  const red = Number.parseInt(color.slice(1, 3), 16)
  const green = Number.parseInt(color.slice(3, 5), 16)
  const blue = Number.parseInt(color.slice(5, 7), 16)
  return `rgba(${red}, ${green}, ${blue}, ${Math.max(0, Math.min(100, opacity)) / 100})`
}

function isPointOnContentText(element: HTMLElement, clientX: number, clientY: number): boolean {
  const range = document.createRange()
  range.selectNodeContents(element)
  return Array.from(range.getClientRects()).some((rect) => (
    clientX >= rect.left
    && clientX <= rect.right
    && clientY >= rect.top
    && clientY <= rect.bottom
  ))
}

function getLineSvgEndpoints(line: Extract<ThemeElement, { type: 'line' }>): LineSvgEndpoints {
  const viewWidth = Math.max(line.width, 0.1)
  const viewHeight = Math.max(line.height, 0.1)
  const xSpan = (line.width / viewWidth) * 100
  const ySpan = (line.height / viewHeight) * 100
  const centerX = line.width === 0 ? 0 : (line.width / 2 / viewWidth) * 100
  const centerY = line.height === 0 ? 0 : (line.height / 2 / viewHeight) * 100

  let endpoints: LineSvgEndpoints
  switch (line.lineDirection) {
    case 'horizontal':
      endpoints = { x1: 0, y1: centerY, x2: xSpan, y2: centerY }
      break
    case 'vertical':
      endpoints = { x1: centerX, y1: 0, x2: centerX, y2: ySpan }
      break
    case 'falling':
      endpoints = { x1: 0, y1: 0, x2: xSpan, y2: ySpan }
      break
    case 'rising':
      endpoints = { x1: 0, y1: ySpan, x2: xSpan, y2: 0 }
      break
    default: {
      const direction: never = line.lineDirection
      throw new Error(`Unsupported line direction: ${direction}`)
    }
  }
  return line.lineReversed
    ? { x1: endpoints.x2, y1: endpoints.y2, x2: endpoints.x1, y2: endpoints.y1 }
    : endpoints
}

function getElementStyle(
  element: ThemeElement,
  backgroundImage?: string,
  theme?: PresentationTheme,
  allowShapeOverflow = false,
): CSSProperties {
  if (element.type === 'line') {
    return {
      position: 'absolute',
      left: `${element.x}%`,
      top: `${element.y}%`,
      width: `${Math.max(element.width, 0.1)}%`,
      height: `${Math.max(element.height, 0.1)}%`,
      overflow: 'visible',
      border: 0,
      background: 'transparent',
      padding: 0,
      zIndex: element.zIndex,
    }
  }

  if (element.type === 'chapterProgress') {
    return {
      position: 'absolute',
      left: `${element.x}%`,
      top: `${element.y}%`,
      width: `${element.width}%`,
      height: `${element.height}%`,
      overflow: 'hidden',
      padding: 0,
      background: 'transparent',
      zIndex: element.zIndex,
    }
  }

  const componentHostBackgroundOpacity = element.binding === 'slide.body'
    && element.componentIds.length > 0
    ? element.backgroundOpacity ?? 0
    : element.backgroundOpacity
  const isComponentHost = element.binding === 'slide.body' && element.componentIds.length > 0
  const componentHostTextOpacity = isComponentHost
    ? element.colorOpacity ?? 0
    : element.colorOpacity

  return {
    position: 'absolute',
    left: `${element.x}%`,
    top: `${element.y}%`,
    width: `${element.width}%`,
    minHeight: `${element.height}%`,
    height: 'auto',
    display: 'flex',
    alignItems: 'flex-start',
    overflow: allowShapeOverflow ? 'visible' : 'hidden',
    padding: '0 1.2%',
    backgroundColor: colorWithOpacity(element.backgroundColor, componentHostBackgroundOpacity),
    border: `1px solid ${colorWithOpacity(element.borderColor, element.borderOpacity)}`,
    backgroundImage: backgroundImage ? `url("${backgroundImage}")` : undefined,
    ...getBackgroundImageStyle(element),
    color: isComponentHost && componentHostTextOpacity === 0
      ? theme?.colors.foreground ?? element.color
      : colorWithOpacity(element.color, componentHostTextOpacity),
    fontSize: element.fontSize === null ? undefined : toCanvasLength(element.fontSize),
    fontFamily: element.fontFamily || theme?.typography.bodyFont,
    fontWeight: element.fontWeight === 'medium' ? 500 : element.fontWeight,
    textAlign: element.align,
    justifyContent: element.align === 'left' || element.align === 'justify' ? 'flex-start' : element.align === 'right' ? 'flex-end' : 'center',
    lineHeight: 1.2,
    cursor: 'default',
    whiteSpace: element.binding === 'slide.body' || element.binding === 'toc.items' ? 'normal' : 'pre-wrap',
    zIndex: element.zIndex,
  }
}

function hasShapeComponentOverflow(component: ReusableComponent | undefined): boolean {
  return component?.type === 'shape' && shapeComponentHasOverflow(component)
}

export function SlideView({
  slide,
  presentation,
  theme = defaultTheme,
  assets = {},
  components = [],
  listFontSizeMode = 'theme',
  shapeEditorComponentId,
  shapeEditorOverlay,
  shapeEditorPreviewOffset,
  onNavigate,
  selectedContentBlockId,
  selectedContentBlockIds,
  contentBlockDecorations,
  contentBlockPositions,
  shapeGraphicInstances = [],
  selectedShapeGraphicInstanceId,
  interactiveShapeGraphics = false,
  onSelectShapeGraphicInstance,
  onUpdateShapeGraphicInstance,
  onUpdateContentDecoration,
  onUpdateContentBlockPosition,
  onUpdateContentBlockPositions,
  onClearContentSelection,
  onEditContentDecoration,
  onSelectContentBlock,
  onEditContentBlock,
  selectedElementId,
  selectedElementIds,
  onSelectElement,
  onSelectElements,
  onMoveElement,
  onMoveElements,
  onResizeElement,
  onDuplicateElement,
  onInteractionStart,
  onInteractionEnd,
  interactive = false,
}: SlideViewProps) {
  const interaction = useRef<LayoutInteraction | null>(null)
  const marqueeInteraction = useRef<MarqueeInteraction | null>(null)
  const contentDecorationInteraction = useRef<ContentDecorationInteraction | null>(null)
  const contentBlockPositionInteraction = useRef<ContentBlockPositionInteraction | null>(null)
  const suppressMarqueeClick = useRef(false)
  const suppressContentBlockClick = useRef(false)
  const slideElementRef = useRef<HTMLElement | null>(null)
  const [marquee, setMarquee] = useState<SelectionMarquee | null>(null)
  const [decorationPreview, setDecorationPreview] = useState<{
    blockId: string
    decoration: MotionDecoration
  } | null>(null)
  const [contentPositionPreview, setContentPositionPreview] = useState<{
    [blockId: string]: ContentBlockPosition
  } | null>(null)

  useEffect(() => {
    const root = slideElementRef.current
    if (!root) return
    const updateCodeBlockMaxHeights = () => {
      const slideBounds = root.getBoundingClientRect()
      const bottomGap = slideBounds.height * 0.05
      root.querySelectorAll<HTMLElement>('pre[data-markdeck-id]').forEach((element) => {
        const availableHeight = Math.max(0, slideBounds.bottom - element.getBoundingClientRect().top - bottomGap)
        const firstLine = element.querySelector<HTMLElement>('.code-line')
        const lineHeight = firstLine?.getBoundingClientRect().height
          || Number.parseFloat(getComputedStyle(element).lineHeight)
          || Number.parseFloat(getComputedStyle(element).fontSize) * 1.2
        const completeLineHeight = lineHeight > 0
          ? Math.floor((availableHeight + 0.5) / lineHeight) * lineHeight
          : availableHeight
        const maxHeight = `${completeLineHeight}px`
        if (element.style.getPropertyValue('--markdeck-code-max-height') !== maxHeight) {
          element.style.setProperty('--markdeck-code-max-height', maxHeight)
        }
      })
    }
    root.querySelectorAll<HTMLElement>('[data-markdeck-id]').forEach((element) => {
      const blockId = element.dataset.markdeckId
      const decoration = decorationPreview && blockId === decorationPreview.blockId
        ? decorationPreview.decoration
        : blockId ? contentBlockDecorations?.[blockId] : undefined
      const position = blockId
        ? contentPositionPreview?.[blockId] ?? contentBlockPositions?.[blockId]
        : undefined
      const isSelected = blockId === selectedContentBlockId
        || selectedContentBlockIds?.has(blockId ?? '') === true
      let resizeHandle = element.querySelector<HTMLButtonElement>(':scope > [data-code-resize-handle]')
      if (element.tagName === 'PRE' && isSelected) {
        if (!resizeHandle) {
          resizeHandle = document.createElement('button')
          resizeHandle.type = 'button'
          resizeHandle.className = 'code-block-resize-handle'
          resizeHandle.dataset.codeResizeHandle = 'true'
          resizeHandle.setAttribute('aria-label', '调整代码块高度')
          resizeHandle.title = '拖动以调整代码块高度'
          element.append(resizeHandle)
        }
      } else {
        resizeHandle?.remove()
      }
      element.classList.toggle(
        'is-content-selected',
        isSelected,
      )
      element.classList.toggle('has-motion-background', decoration !== undefined)
      element.classList.toggle('has-content-position', position !== undefined)
      element.classList.toggle('has-code-block-height', element.tagName === 'PRE' && position?.heightPercent !== undefined)
      if (decoration) {
        element.style.setProperty(
          '--markdeck-motion-background',
          colorWithOpacity(
            decoration.customColor ?? theme.colors[decoration.colorToken],
            decoration.opacity,
          ),
        )
        element.style.setProperty('--markdeck-motion-offset-x', `${decoration.offsetX}%`)
        element.style.setProperty('--markdeck-motion-offset-y', `${decoration.offsetY}%`)
        element.style.setProperty('--markdeck-motion-width', `${decoration.widthPercent}%`)
        element.style.setProperty('--markdeck-motion-height', `${decoration.minHeightPercent}%`)
        element.style.setProperty('--markdeck-motion-padding', `${decoration.paddingEm}em`)
      } else {
        element.style.removeProperty('--markdeck-motion-background')
        element.style.removeProperty('--markdeck-motion-offset-x')
        element.style.removeProperty('--markdeck-motion-offset-y')
        element.style.removeProperty('--markdeck-motion-width')
        element.style.removeProperty('--markdeck-motion-height')
        element.style.removeProperty('--markdeck-motion-padding')
      }
      if (position) {
        element.style.setProperty('--markdeck-content-offset-x', `${position.offsetX}%`)
        element.style.setProperty('--markdeck-content-offset-y', `${position.offsetY}%`)
        if (position.heightPercent !== undefined) {
          element.style.setProperty('--markdeck-code-height', `${position.heightPercent}cqh`)
        } else {
          element.style.removeProperty('--markdeck-code-height')
        }
      } else {
        element.style.removeProperty('--markdeck-content-offset-x')
        element.style.removeProperty('--markdeck-content-offset-y')
        element.style.removeProperty('--markdeck-code-height')
      }
    })
    updateCodeBlockMaxHeights()
    const resizeObserver = new ResizeObserver(updateCodeBlockMaxHeights)
    resizeObserver.observe(root)
    root.querySelectorAll<HTMLElement>('[data-markdeck-id]').forEach((element) => {
      resizeObserver.observe(element)
    })
    return () => resizeObserver.disconnect()
  }, [
    contentBlockDecorations,
    contentBlockPositions,
    contentPositionPreview,
    decorationPreview,
    selectedContentBlockId,
    selectedContentBlockIds,
    slide.html,
    slide.id,
    theme.colors,
  ])
  const style = {
    ...getThemeStyle(theme),
    position: 'relative',
    padding: 0,
    containerType: 'size',
  } as CSSProperties
  const layout = getSlideLayout(slide, theme)
  const componentMap = new Map(components.map((component) => [component.id, component]))
  const componentStyles = layout.elements.flatMap((element) => {
    if (element.type !== 'shape') {
      return []
    }
    const styles: string[] = []
    if (element.binding === 'slide.body') {
      const selector = `.layout-element[data-element-id="${element.id}"] .layout-element-content`
      const componentTextColorOverride = element.componentIds.length > 0 && (element.colorOpacity ?? 0) > 0
        ? colorWithOpacity(element.color, element.colorOpacity)
        : undefined
      const hasShapeComponent = element.componentIds.some(
        (id) => componentMap.get(id)?.type === 'shape',
      )
      styles.push(...element.componentIds.flatMap((id) => {
        const component = componentMap.get(id)
        return component
          ? [renderComponentStyles(
            component,
            hasShapeComponent && component.type !== 'shape'
              ? `${selector}>.reusable-component-text`
              : selector,
            listFontSizeMode === 'theme' && element.fontSize !== null ? 'inherit' : undefined,
            listFontSizeMode === 'component' && element.fontSize !== null
              ? '1.55'
              : undefined,
            false,
            componentTextColorOverride,
          )]
          : []
      }))
      if (listFontSizeMode === 'theme' && element.fontSize !== null) {
        styles.push(`${selector} .reusable-component-list>ul>li{font-size:inherit}`)
      }
    }
    const decorationSelector = `.layout-element[data-element-id="${element.id}"]`
    styles.push(...element.decorationComponentIds.flatMap((id) => {
      const component = componentMap.get(id)
      return component?.type === 'shape'
        ? [renderShapeComponentDecoration(component, decorationSelector)]
        : []
    }))
    return styles
  }).join('\n')

  const getCanvasPoint = (clientX: number, clientY: number, bounds: DOMRect) => ({
    x: Math.max(0, Math.min(100, ((clientX - bounds.left) / bounds.width) * 100)),
    y: Math.max(0, Math.min(100, ((clientY - bounds.top) / bounds.height) * 100)),
  })

  const updateMarquee = (event: ReactPointerEvent<HTMLElement>) => {
    const active = marqueeInteraction.current
    if (!active || active.pointerId !== event.pointerId) return
    if (!active.moved && Math.hypot(event.clientX - active.startClientX, event.clientY - active.startClientY) < 3) return

    active.moved = true
    active.current = getCanvasPoint(event.clientX, event.clientY, active.bounds)
    setMarquee({
      left: Math.min(active.start.x, active.current.x),
      top: Math.min(active.start.y, active.current.y),
      width: Math.abs(active.current.x - active.start.x),
      height: Math.abs(active.current.y - active.start.y),
    })
  }

  const finishMarquee = (event: ReactPointerEvent<HTMLElement>, canceled = false) => {
    const active = marqueeInteraction.current
    if (!active || active.pointerId !== event.pointerId) return

    if (!canceled) {
      updateMarquee(event)
      if (active.moved) {
        const bounds: MarqueeBounds = {
          left: Math.min(active.start.x, active.current.x),
          top: Math.min(active.start.y, active.current.y),
          right: Math.max(active.start.x, active.current.x),
          bottom: Math.max(active.start.y, active.current.y),
        }
        const selection = getMarqueeSelection(layout.elements, bounds)
        if (active.additive) {
          for (const id of active.initialSelection) selection.add(id)
        }
        onSelectElements?.(selection)
        suppressMarqueeClick.current = true
      }
    }

    marqueeInteraction.current = null
    setMarquee(null)
  }

  const handleContentDecorationPointerDownCapture = (event: ReactPointerEvent<HTMLElement>) => {
    if (!onUpdateContentDecoration || event.button !== 0) return false
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-markdeck-id]')
      : null
    const blockId = target?.dataset.markdeckId
    if (!target || !blockId || target.closest('a,button,input,textarea,select')) return false
    if (onUpdateContentBlockPosition && target.querySelector('.reusable-component-inline')) return false
    const isSelected = blockId === selectedContentBlockId
      || selectedContentBlockIds?.has(blockId) === true
    const decoration = contentBlockDecorations?.[blockId]
    if (!isSelected || !decoration) return false

    const parentBounds = target.parentElement?.getBoundingClientRect()
    if (!parentBounds || parentBounds.width === 0 || parentBounds.height === 0) return false
    const bounds = target.getBoundingClientRect()
    const resizeHandleSize = 18
    const mode = event.clientX >= bounds.right - resizeHandleSize
      && event.clientY >= bounds.bottom - resizeHandleSize
      ? 'resize'
      : 'move'

    contentDecorationInteraction.current = {
      pointerId: event.pointerId,
      blockId,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      parentBounds,
      original: decoration,
      moved: false,
    }
    target.setPointerCapture(event.pointerId)
    return true
  }

  const handleContentBlockPositionPointerDownCapture = (event: ReactPointerEvent<HTMLElement>) => {
    if ((!onUpdateContentBlockPositions && !onUpdateContentBlockPosition) || event.button !== 0) return false
    const resizeHandle = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-code-resize-handle]')
      : null
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-markdeck-id]')
      : null
    const blockId = target?.dataset.markdeckId
    if (!target || !blockId || (target.closest('a,button,input,textarea,select') && !resizeHandle)) return false
    const isSelected = blockId === selectedContentBlockId
      || selectedContentBlockIds?.has(blockId) === true
    if (!isSelected) return false

    const parentBounds = target.parentElement?.getBoundingClientRect()
    const slideBounds = slideElementRef.current?.getBoundingClientRect()
    if (!parentBounds || parentBounds.width === 0 || parentBounds.height === 0 || !slideBounds || slideBounds.height === 0) return false
    const isCodeBlock = target.tagName === 'PRE'
    const bounds = target.getBoundingClientRect()
    const resizeHandleSize = 18
    const mode = isCodeBlock && resizeHandle
      ? 'resize-code'
      : isCodeBlock
      && event.clientX >= bounds.right - resizeHandleSize
      && event.clientY >= bounds.bottom - resizeHandleSize
      ? 'resize-code'
      : 'move'
    const blockIds = selectedContentBlockIds?.has(blockId)
      && mode === 'move'
      ? [...selectedContentBlockIds]
      : [blockId]
    const originalPositions: Record<string, ContentBlockPosition> = {}
    for (const selectedBlockId of blockIds) {
      originalPositions[selectedBlockId] = contentBlockPositions?.[selectedBlockId]
        ?? { offsetX: 0, offsetY: 0 }
    }
    contentBlockPositionInteraction.current = {
      pointerId: event.pointerId,
      blockIds,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      parentBounds,
      slideHeight: slideBounds.height,
      initialBlockHeightPercent: mode === 'resize-code'
        ? contentBlockPositions?.[blockId]?.heightPercent ?? (bounds.height / slideBounds.height) * 100
        : undefined,
      originalPositions,
      moved: false,
    }
    target.setPointerCapture(event.pointerId)
    return true
  }

  const getUpdatedContentBlockPositions = (
    active: ContentBlockPositionInteraction,
    event: ReactPointerEvent<HTMLElement>,
  ): Record<string, ContentBlockPosition> => {
    if (active.mode === 'resize-code') {
      const blockId = active.blockIds[0]
      if (!blockId) return {}
      const original = active.originalPositions[blockId] ?? { offsetX: 0, offsetY: 0 }
      const deltaHeight = ((event.clientY - active.startY) / active.slideHeight) * 100
      return {
        [blockId]: resizeCodeBlockPosition(
          original,
          (active.initialBlockHeightPercent ?? 5) + deltaHeight,
        ),
      }
    }
    const deltaX = ((event.clientX - active.startX) / active.parentBounds.width) * 100
    const deltaY = ((event.clientY - active.startY) / active.parentBounds.height) * 100
    return Object.fromEntries(active.blockIds.map((blockId) => [
      blockId,
      moveContentBlockPosition(active.originalPositions[blockId] ?? { offsetX: 0, offsetY: 0 }, deltaX, deltaY),
    ]))
  }

  const updateContentBlockPositionInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    const active = contentBlockPositionInteraction.current
    if (!active || active.pointerId !== event.pointerId) return
    if (!active.moved && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 2) return
    active.moved = true
    setContentPositionPreview(getUpdatedContentBlockPositions(active, event))
    event.preventDefault()
  }

  const finishContentBlockPositionInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    canceled = false,
  ) => {
    const active = contentBlockPositionInteraction.current
    if (!active || active.pointerId !== event.pointerId) return
    if (!canceled && active.moved) {
      const positions = getUpdatedContentBlockPositions(active, event)
      if (onUpdateContentBlockPositions) onUpdateContentBlockPositions(positions)
      else {
        Object.entries(positions).forEach(([blockId, position]) => {
          onUpdateContentBlockPosition?.(blockId, position)
        })
      }
      suppressContentBlockClick.current = true
    }
    contentBlockPositionInteraction.current = null
    setContentPositionPreview(null)
  }

  const getUpdatedContentDecoration = (
    active: ContentDecorationInteraction,
    event: ReactPointerEvent<HTMLElement>,
  ): MotionDecoration => {
    const deltaX = ((event.clientX - active.startX) / active.parentBounds.width) * 100
    const deltaY = ((event.clientY - active.startY) / active.parentBounds.height) * 100
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
    if (active.mode === 'move') {
      return {
        ...active.original,
        offsetX: clamp(active.original.offsetX + deltaX, -100, 100),
        offsetY: clamp(active.original.offsetY + deltaY, -100, 100),
      }
    }
    return {
      ...active.original,
      widthPercent: clamp(active.original.widthPercent + deltaX, 10, 200),
      minHeightPercent: clamp(active.original.minHeightPercent + deltaY, 0, 100),
    }
  }

  const updateContentDecorationInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    const active = contentDecorationInteraction.current
    if (!active || active.pointerId !== event.pointerId) return
    if (!active.moved && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 2) return
    active.moved = true
    setDecorationPreview({
      blockId: active.blockId,
      decoration: getUpdatedContentDecoration(active, event),
    })
    event.preventDefault()
  }

  const finishContentDecorationInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    canceled = false,
  ) => {
    const active = contentDecorationInteraction.current
    if (!active || active.pointerId !== event.pointerId) return
    if (!canceled && active.moved) {
      onUpdateContentDecoration?.(
        active.blockId,
        getUpdatedContentDecoration(active, event),
      )
    }
    contentDecorationInteraction.current = null
    setDecorationPreview(null)
  }

  const handlePointerDownCapture = (event: ReactPointerEvent<HTMLElement>) => {
    if (
      !handleContentDecorationPointerDownCapture(event)
      && !handleContentBlockPositionPointerDownCapture(event)
    ) {
      handleMarqueePointerDownCapture(event)
    }
  }

  const handlePointerMoveCapture = (event: ReactPointerEvent<HTMLElement>) => {
    updateContentDecorationInteraction(event)
    updateContentBlockPositionInteraction(event)
    updateMarquee(event)
  }

  const handlePointerUpCapture = (event: ReactPointerEvent<HTMLElement>) => {
    finishContentDecorationInteraction(event)
    finishContentBlockPositionInteraction(event)
    finishMarquee(event)
  }

  const handlePointerCancelCapture = (event: ReactPointerEvent<HTMLElement>) => {
    finishContentDecorationInteraction(event, true)
    finishContentBlockPositionInteraction(event, true)
    finishMarquee(event, true)
  }

  const handleMarqueePointerDownCapture = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target instanceof Element ? event.target : null
    const canvasBackground = target?.closest<HTMLElement>('.layout-element-canvas-background') ?? null
    const targetElementNode = target?.closest<HTMLElement>('[data-element-id]') ?? null
    const targetElementId = targetElementNode?.dataset.elementId
    const targetElement = layout.elements.find((element) => element.id === targetElementId)
    if (!interactive || !onSelectElements || event.button !== 0) return
    if (target?.closest('.layout-resize-handle')) return
    if (event.target !== event.currentTarget && !canvasBackground && !targetElement?.locked) return

    const bounds = event.currentTarget.getBoundingClientRect()
    if (bounds.width === 0 || bounds.height === 0) return
    const start = getCanvasPoint(event.clientX, event.clientY, bounds)
    const currentSelection = selectedElementIds
      ?? new Set(selectedElementId ? [selectedElementId] : [])
    const initialSelection = event.shiftKey
      ? new Set(Array.from(currentSelection).filter((id) => {
        const element = layout.elements.find((candidate) => candidate.id === id)
        return element !== undefined
          && !element.locked
          && !(element.x === 0 && element.y === 0 && element.width === 100 && element.height === 100)
      }))
      : new Set<string>()

    suppressMarqueeClick.current = false
    marqueeInteraction.current = {
      pointerId: event.pointerId,
      bounds,
      startClientX: event.clientX,
      startClientY: event.clientY,
      start,
      current: start,
      moved: false,
      additive: event.shiftKey,
      initialSelection,
    }
    setMarquee(null)
    const captureTarget = canvasBackground
      ?? (targetElement?.locked ? targetElementNode : null)
      ?? event.currentTarget
    captureTarget.setPointerCapture(event.pointerId)
  }

  const renderElement = (element: ThemeElement) => {
    const content = element.type === 'shape' ? getBindingValue(element, slide, presentation) : ''
    const isHtml = element.type === 'shape' && (element.binding === 'slide.body' || element.binding === 'toc.items')
    const hasBodyShapeComponent = element.type === 'shape'
      && element.binding === 'slide.body'
      && element.componentIds.some((id) => componentMap.get(id)?.type === 'shape')
    const bodyContent = hasBodyShapeComponent
      ? `<div class="reusable-component-text">${content}</div>`
      : content
    const hasShapeEditorOverlay = Boolean(
      shapeEditorOverlay
      && shapeEditorComponentId
      && element.type === 'shape'
      && element.binding === 'slide.body'
      && element.componentIds.includes(shapeEditorComponentId),
    )
    const allowShapeOverflow = element.type === 'shape'
      && [...element.componentIds, ...element.decorationComponentIds].some((id) => (
        hasShapeComponentOverflow(componentMap.get(id))
      ))
    const elementStyle = getElementStyle(
      element,
      element.type === 'shape' && element.backgroundImage ? assets[element.backgroundImage] : undefined,
      theme,
      allowShapeOverflow,
    )
    const selected = interactive
      && !element.locked
      && (selectedElementIds?.has(element.id) ?? selectedElementId === element.id)
    const isCanvasBackground = element.x === 0 && element.y === 0 && element.width === 100 && element.height === 100
    const elementResizeHandles = element.type === 'line'
      ? lineOperationBoxHandles
      : rectangleOperationBoxHandles
    const lineSvgEndpoints = element.type === 'line' ? getLineSvgEndpoints(element) : undefined
    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (marqueeInteraction.current?.pointerId === event.pointerId) return
      if (!interactive || element.locked || !onMoveElement) return
      if (event.target instanceof Element && event.target.closest('.layout-resize-handle')) return
      event.preventDefault()
      event.stopPropagation()
      
      const isDuplicate = event.metaKey || event.ctrlKey
      if (isDuplicate && onDuplicateElement && !selectedElementIds?.has(element.id)) {
        onDuplicateElement(element.id)
        return
      }
      
      // 检查是否在已选中的元素上点击
      const isAlreadySelected = selectedElementIds?.has(element.id)
      
      // 处理Shift多选（添加或切换选择）
      if (event.shiftKey && onSelectElements) {
        const newSelection = new Set<string>(
          selectedElementIds ?? (selectedElementId ? [selectedElementId] : []),
        )
        if (newSelection.has(element.id)) {
          newSelection.delete(element.id)
        } else {
          newSelection.add(element.id)
        }
        onSelectElements(newSelection)
      } else if (!isAlreadySelected) {
        // 单选（仅当元素未被选中时）
        const newSelection = new Set([element.id])
        if (onSelectElements) {
          onSelectElements(newSelection)
        } else {
          onSelectElement?.(element.id)
        }
      }
      
      const target = event.currentTarget
      const canvas = target.closest<HTMLElement>('.layout-canvas')
      if (!canvas) return
      const bounds = canvas.getBoundingClientRect()
      const startX = event.clientX
      const startY = event.clientY
      onInteractionStart?.()
      
      // 保存多选时所有元素的原始位置
      const selectedElements = isAlreadySelected && selectedElementIds ? selectedElementIds : new Set([element.id])
      const originalPositions = new Map<string, { x: number; y: number }>()
      for (const elemId of selectedElements) {
        const elem = layout.elements.find(e => e.id === elemId)
        if (elem) {
          originalPositions.set(elemId, { x: elem.x, y: elem.y })
        }
      }
      
      
      interaction.current = {
        pointerId: event.pointerId,
        startX,
        startY,
        bounds,
        original: { x: element.x, y: element.y, width: element.width, height: element.height },
        isDuplicate: false,
        mode: { type: 'move' },
        selectedElements,
        originalPositions,
      }
      
      // 总是调用 setPointerCapture，这样当前元素能接收 pointerMove 事件
      // 虽然有多个元素调用，但容器层的 handleContainerPointerMove 会处理所有的
      target.setPointerCapture(event.pointerId)
    }
    const handleResizePointerDown = (
      direction: HandleDirection,
      event: ReactPointerEvent<HTMLButtonElement>,
    ) => {
      if (!onResizeElement) return
      event.preventDefault()
      event.stopPropagation()
      onSelectElement?.(element.id)
      const target = event.currentTarget
      const canvas = target.closest<HTMLElement>('.layout-canvas')
      if (!canvas) return
      const bounds = canvas.getBoundingClientRect()
      const startX = event.clientX
      const startY = event.clientY
      const original = { x: element.x, y: element.y, width: element.width, height: element.height }
      let mode: LayoutInteraction['mode']
      if (element.type === 'line') {
        if (direction !== 'start' && direction !== 'end') return
        const endpoints = getLineEndpoints(element)
        const movingPoint = direction === 'start' ? endpoints.start : endpoints.end
        mode = {
          type: 'line-endpoint',
          endpoint: direction,
          fixedPoint: direction === 'start' ? endpoints.end : endpoints.start,
          pointerOffset: {
            x: startX - (bounds.left + (movingPoint.x / 100) * bounds.width),
            y: startY - (bounds.top + (movingPoint.y / 100) * bounds.height),
          },
        }
      } else {
        if (direction === 'start' || direction === 'end') return
        mode = { type: 'resize', direction }
      }
      onInteractionStart?.()
      target.setPointerCapture(event.pointerId)
      interaction.current = {
        pointerId: event.pointerId,
        startX,
        startY,
        bounds,
        original,
        isDuplicate: false,
        mode,
      }
    }
    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = interaction.current
      if (!active || active.pointerId !== event.pointerId) return
      let deltaX = ((event.clientX - active.startX) / active.bounds.width) * 100
      let deltaY = ((event.clientY - active.startY) / active.bounds.height) * 100
      
      // Alt键约束：只能垂直或水平移动
      if (event.altKey && active.mode.type === 'move') {
        const absDeltaX = Math.abs(deltaX)
        const absDeltaY = Math.abs(deltaY)
        if (absDeltaX > absDeltaY) {
          deltaY = 0
        } else {
          deltaX = 0
        }
      }
      
      const { x: originalX, y: originalY, width: originalWidth, height: originalHeight } = active.original
      
      if (active.mode.type === 'move') {
        // 多选移动：一次性更新所有选中的元素
        if (active.selectedElements && active.originalPositions && active.selectedElements.size > 1) {
          const updates: Array<{ id: string; x: number; y: number }> = []
          for (const elemId of active.selectedElements) {
            const original = active.originalPositions.get(elemId)
            if (original) {
              const newX = Math.max(0, Math.min(100, original.x + deltaX))
              const newY = Math.max(0, Math.min(100, original.y + deltaY))
              updates.push({ id: elemId, x: newX, y: newY })
            }
          }
          onMoveElements?.(updates)
        } else {
          // 单选移动
          onMoveElement?.(
            element.id,
            Math.max(0, Math.min(100 - originalWidth, originalX + deltaX)),
            Math.max(0, Math.min(100 - originalHeight, originalY + deltaY)),
          )
        }
        return
      }
      if (active.mode.type === 'line-endpoint') {
        const geometry = getLineGeometryAfterEndpointDrag(
          active.mode.fixedPoint,
          {
            x: ((event.clientX - active.mode.pointerOffset.x - active.bounds.left) / active.bounds.width) * 100,
            y: ((event.clientY - active.mode.pointerOffset.y - active.bounds.top) / active.bounds.height) * 100,
          },
          { width: active.bounds.width, height: active.bounds.height },
          event.shiftKey,
          active.mode.endpoint,
        )
        if (geometry) onResizeElement?.(element.id, geometry)
        return
      }
      const { direction } = active.mode
      let x = originalX
      let y = originalY
      let width = originalWidth
      let height = originalHeight
      if (direction.includes('e')) width = Math.max(0, Math.min(100 - x, originalWidth + deltaX))
      if (direction.includes('s')) height = Math.max(0, Math.min(100 - y, originalHeight + deltaY))
      if (direction.includes('w')) {
        x = Math.max(0, Math.min(originalX + originalWidth, originalX + deltaX))
        width = Math.max(0, originalX + originalWidth - x)
      }
      if (direction.includes('n')) {
        y = Math.max(0, Math.min(originalY + originalHeight, originalY + deltaY))
        height = Math.max(0, originalY + originalHeight - y)
      }
      onResizeElement?.(element.id, { x, y, width, height })
    }
    const finishInteraction = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (interaction.current?.pointerId !== event.pointerId) return
      interaction.current = null
      onInteractionEnd?.()
    }

    return (
      <div
        key={element.id}
        className={`layout-element${element.type === 'line' ? ' layout-element-line-wrapper' : ''}${element.type === 'chapterProgress' ? ' layout-element-chapter-progress' : ''}${selected ? ' is-selected' : ''}${isCanvasBackground ? ' layout-element-canvas-background' : ''}${isHtml ? ' layout-element-html' : ''}`}
        data-element-id={element.id}
        data-binding={element.type === 'shape' ? element.binding : undefined}
        data-element-type={element.type}
        style={elementStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishInteraction}
        onPointerCancel={finishInteraction}
        onClick={(event) => {
          if (!interactive) return
          // Shift 多选已在 pointerdown 中处理，避免 click 随后把选择折回单选。
          if (event.shiftKey) {
            event.stopPropagation()
            return
          }
          if (suppressMarqueeClick.current) {
            suppressMarqueeClick.current = false
            event.preventDefault()
            event.stopPropagation()
            return
          }
          event.stopPropagation()
          onSelectElement?.(element.id)
        }}
        onDoubleClick={(event) => {
          if (interactive) event.stopPropagation()
        }}
      >
        {element.type === 'line' ? (
          <svg
            className="layout-element-line"
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <line
              x1={lineSvgEndpoints?.x1}
              y1={lineSvgEndpoints?.y1}
              x2={lineSvgEndpoints?.x2}
              y2={lineSvgEndpoints?.y2}
              stroke="transparent"
              strokeWidth="12"
              pointerEvents="stroke"
            />
            <line
              x1={lineSvgEndpoints?.x1}
              y1={lineSvgEndpoints?.y1}
              x2={lineSvgEndpoints?.x2}
              y2={lineSvgEndpoints?.y2}
              stroke={colorWithOpacity(element.borderColor, element.borderOpacity)}
              strokeWidth={`${(element.borderWidth ?? 1) / 9}cqw`}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : element.type === 'chapterProgress' ? (
          <ChapterProgressBar element={element} progress={slide.chapterProgress} />
        ) : isHtml
          ? hasShapeEditorOverlay ? (
            <div
              className="shape-component-preview-offset"
              style={shapeEditorPreviewOffset
                ? {
                  position: 'absolute',
                  left: `${shapeEditorPreviewOffset.x}%`,
                  top: `${shapeEditorPreviewOffset.y}%`,
                  width: '100%',
                  height: '100%',
                }
                : undefined}
            >
              <div className="layout-element-content">
                <div
                  className="shape-component-preview-html"
                  dangerouslySetInnerHTML={{ __html: content }}
                />
                {shapeEditorOverlay}
              </div>
            </div>
          ) : (
            <div className="layout-element-content" dangerouslySetInnerHTML={{ __html: bodyContent }} />
          )
          : element.type === 'shape' && element.decorationComponentIds.length > 0
            ? <span>{content}</span>
            : content}
        {selected && onResizeElement && (
          <SelectionOperationBox
            style={{ inset: 0 }}
            frame={element.type !== 'line'}
            handles={element.type === 'line' && lineSvgEndpoints
              ? elementResizeHandles.map((handle) => ({
                ...handle,
                left: `${handle.direction === 'start' ? lineSvgEndpoints.x1 : lineSvgEndpoints.x2}%`,
                top: `${handle.direction === 'start' ? lineSvgEndpoints.y1 : lineSvgEndpoints.y2}%`,
              }))
              : elementResizeHandles}
            className={element.type === 'line' ? 'is-line' : ''}
            getHandleAriaLabel={(label) => `调整${element.name}大小：${label}`}
            onHandlePointerDown={handleResizePointerDown}
          />
        )}
      </div>
    )
  }

  return (
    <article
      ref={slideElementRef}
      className={`presentation-slide slide layout-canvas layout-${layout.pageType} layout-${slide.layout}${onSelectContentBlock ? ' has-content-selection' : ''}`}
      data-id={slide.id}
      data-layout-id={layout.id}
      style={style}
      onClick={(event) => {
        if (suppressContentBlockClick.current) {
          suppressContentBlockClick.current = false
          event.preventDefault()
          event.stopPropagation()
          return
        }
        if (suppressMarqueeClick.current) {
          suppressMarqueeClick.current = false
          event.preventDefault()
          event.stopPropagation()
          return
        }
        if (layout.pageType === 'toc') {
          const target = event.target
          if (!(target instanceof Element)) return
          const tocButton = target.closest<HTMLButtonElement>('[data-slide]')
          const targetSlideId = tocButton?.dataset.slide
          if (targetSlideId) {
            event.preventDefault()
            onNavigate?.(targetSlideId)
          }
        } else if (onSelectContentBlock) {
          const target = event.target
          if (!(target instanceof Element) || target.closest('a,button,input,textarea,select')) return
          const targetId = target.closest<HTMLElement>('[data-markdeck-id]')?.dataset.markdeckId
          const contentBlock = slide.contentBlocks?.find((block) => block.id === targetId)
          if (contentBlock) onSelectContentBlock(contentBlock, event.shiftKey)
          else onClearContentSelection?.()
        } else if (interactive && event.target === event.currentTarget) {
          // 点击空白区域时取消选择
          if (onSelectElements) {
            onSelectElements(new Set())
          } else {
            onSelectElement?.(null)
          }
        }
      }}
      onDoubleClick={(event) => {
        const target = event.target
        if (!(target instanceof Element) || target.closest('a,button,input,textarea,select')) return
        const contentElement = target.closest<HTMLElement>('[data-markdeck-id]')
        const targetId = contentElement?.dataset.markdeckId
        const contentBlock = slide.contentBlocks?.find((block) => block.id === targetId)
        if (!contentBlock || !contentElement) return
        event.preventDefault()
        event.stopPropagation()
        if (
          targetId
          && contentBlockDecorations?.[targetId]
          && onEditContentDecoration
          && !isPointOnContentText(contentElement, event.clientX, event.clientY)
        ) {
          onEditContentDecoration(targetId)
          return
        }
        onEditContentBlock?.(contentBlock)
      }}
      onPointerDownCapture={handlePointerDownCapture}
      onPointerMoveCapture={handlePointerMoveCapture}
      onPointerUpCapture={handlePointerUpCapture}
      onPointerCancelCapture={handlePointerCancelCapture}
    >
      {componentStyles && <style>{componentStyles}</style>}
      {layout.elements.map(renderElement)}
      {shapeGraphicInstances.length > 0 && (
        <ShapeGraphicInstanceLayer
          slideId={slide.id}
          instances={shapeGraphicInstances}
          components={components}
          selectedInstanceId={selectedShapeGraphicInstanceId}
          textColor={theme.colors.foreground}
          fontFamily={theme.typography.bodyFont}
          interactive={interactiveShapeGraphics}
          onSelect={onSelectShapeGraphicInstance}
          onUpdate={onUpdateShapeGraphicInstance}
        />
      )}
      {marquee && (
        <div
          className="layout-marquee-selection"
          aria-hidden="true"
          style={{
            left: `${marquee.left}%`,
            top: `${marquee.top}%`,
            width: `${marquee.width}%`,
            height: `${marquee.height}%`,
          }}
        />
      )}
      {interactive && (
        <div
          className="layout-canvas-empty"
          aria-hidden="true"
          onClick={() => {
            if (suppressMarqueeClick.current) {
              suppressMarqueeClick.current = false
              return
            }
            if (onSelectElements) {
              onSelectElements(new Set())
            } else {
              onSelectElement?.(null)
            }
          }}
        />
      )}
    </article>
  )
}
