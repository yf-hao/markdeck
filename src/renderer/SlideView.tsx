import { useRef, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { Presentation, Slide } from '../core/model'
import {
  defaultTheme,
  getThemeStyle,
  type PresentationTheme,
  type ThemeElement,
  type ThemeLayout,
} from '../project/domain/theme'
import { getBackgroundImageStyle } from './backgroundImageStyle'

interface SlideViewProps {
  slide: Slide
  presentation: Presentation
  theme?: PresentationTheme
  assets?: Record<string, string>
  onNavigate?: (slideId: string) => void
  selectedElementId?: string
  selectedElementIds?: Set<string>
  onSelectElement?: (elementId: string | null) => void
  onSelectElements?: (elementIds: Set<string>) => void
  onMoveElement?: (elementId: string, x: number, y: number) => void
  onMoveElements?: (updates: Array<{ id: string; x: number; y: number }>) => void
  onResizeElement?: (elementId: string, x: number, y: number, width: number, height: number) => void
  onDuplicateElement?: (elementId: string) => void
  onInteractionStart?: () => void
  onInteractionEnd?: () => void
  interactive?: boolean
}

const resizeHandles = [
  { direction: 'n', label: '上' },
  { direction: 'ne', label: '右上' },
  { direction: 'e', label: '右' },
  { direction: 'se', label: '右下' },
  { direction: 's', label: '下' },
  { direction: 'sw', label: '左下' },
  { direction: 'w', label: '左' },
  { direction: 'nw', label: '左上' },
] as const

const lineResizeHandles = [
  { direction: 'w', label: '左端' },
  { direction: 'e', label: '右端' },
] as const

type ResizeDirection = (typeof resizeHandles)[number]['direction']

interface LayoutInteraction {
  pointerId: number
  startX: number
  startY: number
  bounds: DOMRect
  original: { x: number; y: number; width: number; height: number }
  isDuplicate: boolean
  mode: { type: 'move' } | { type: 'resize'; direction: ResizeDirection }
  selectedElements?: Set<string>
  originalPositions?: Map<string, { x: number; y: number }>
}

function getSlideLayout(slide: Slide, theme: PresentationTheme): ThemeLayout {
  if (slide.type === 'cover') {
    return theme.layouts[theme.layoutDefaults.cover] ?? theme.layouts.cover
  }
  if (slide.type === 'toc') {
    return theme.layouts[theme.layoutDefaults.toc] ?? theme.layouts.toc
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

function getElementStyle(element: ThemeElement, backgroundImage?: string, theme?: PresentationTheme): CSSProperties {
  if (element.type === 'line') {
    return {
      position: 'absolute',
      left: `${element.x}%`,
      top: `${element.y}%`,
      width: `${element.width}%`,
      height: `${element.height}%`,
      overflow: 'visible',
      border: 0,
      background: 'transparent',
      padding: 0,
      zIndex: element.zIndex,
    }
  }

  return {
    position: 'absolute',
    left: `${element.x}%`,
    top: `${element.y}%`,
    width: `${element.width}%`,
    minHeight: `${element.height}%`,
    height: 'auto',
    display: 'flex',
    alignItems: 'flex-start',
    overflow: 'hidden',
    padding: '0 1.2%',
    backgroundColor: colorWithOpacity(element.backgroundColor, element.backgroundOpacity),
    border: `1px solid ${colorWithOpacity(element.borderColor, element.borderOpacity)}`,
    backgroundImage: backgroundImage ? `url("${backgroundImage}")` : undefined,
    ...getBackgroundImageStyle(element),
    color: colorWithOpacity(element.color, element.colorOpacity),
    fontSize: `${element.fontSize / 1280 * 100}cqw`,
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

export function SlideView({
  slide,
  presentation,
  theme = defaultTheme,
  assets = {},
  onNavigate,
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
  const style = {
    ...getThemeStyle(theme),
    position: 'relative',
    padding: 0,
    containerType: 'size',
  } as CSSProperties
  const layout = getSlideLayout(slide, theme)

  const handleContainerPointerMove = (event: ReactPointerEvent<HTMLArticleElement>) => {
    // 拖拽由元素层的 handlePointerMove 处理
  }

  const handleContainerPointerUp = (event: ReactPointerEvent<HTMLArticleElement>) => {
    // 由元素层的 finishInteraction 处理
  }

  const renderElement = (element: ThemeElement) => {
    const content = element.type === 'line' ? '' : getBindingValue(element, slide, presentation)
    const isHtml = element.type === 'shape' && (element.binding === 'slide.body' || element.binding === 'toc.items')
    const elementStyle = getElementStyle(
      element,
      element.type === 'shape' && element.backgroundImage ? assets[element.backgroundImage] : undefined,
      theme,
    )
    const selected = interactive && (selectedElementIds?.has(element.id) ?? selectedElementId === element.id)
    const isCanvasBackground = element.x === 0 && element.y === 0 && element.width === 100 && element.height === 100
    const elementResizeHandles = element.type === 'line' ? lineResizeHandles : resizeHandles
    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!interactive || !onMoveElement) return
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
        const newSelection = new Set(selectedElementIds || (selectedElementId ? new Set([selectedElementId]) : new Set()))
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
      direction: ResizeDirection,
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
      onInteractionStart?.()
      target.setPointerCapture(event.pointerId)
      interaction.current = {
        pointerId: event.pointerId,
        startX,
        startY,
        bounds,
        original,
        isDuplicate: false,
        mode: { type: 'resize', direction },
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
      onResizeElement?.(element.id, x, y, width, height)
    }
    const finishInteraction = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (interaction.current?.pointerId !== event.pointerId) return
      interaction.current = null
      onInteractionEnd?.()
    }

    return (
      <div
        key={element.id}
        className={`layout-element${element.type === 'line' ? ' layout-element-line-wrapper' : ''}${selected ? ' is-selected' : ''}${isCanvasBackground ? ' layout-element-canvas-background' : ''}${isHtml ? ' layout-element-html' : ''}`}
        data-element-id={element.id}
        data-binding={element.type === 'shape' ? element.binding : undefined}
        style={elementStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishInteraction}
        onPointerCancel={finishInteraction}
        onClick={(event) => {
          if (!interactive) return
          event.stopPropagation()
          onSelectElement?.(element.id)
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        {element.type === 'line' ? (
          <svg
            className="layout-element-line"
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <line x1="0" y1="50" x2="100" y2="50" stroke="transparent" strokeWidth="12" pointerEvents="stroke" />
            <line
              x1="0"
              y1="50"
              x2="100"
              y2="50"
              stroke={colorWithOpacity(element.borderColor, element.borderOpacity)}
              strokeWidth={element.borderWidth ?? 1}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : isHtml
          ? <div className="layout-element-content" dangerouslySetInnerHTML={{ __html: content }} />
          : content}
        {selected && onResizeElement && elementResizeHandles.map(({ direction, label }) => (
          <button
            type="button"
            key={direction}
            className={`layout-resize-handle layout-resize-${direction}`}
            aria-label={`调整${element.name}大小：${label}`}
            onPointerDown={(event) => handleResizePointerDown(direction, event)}
            onClick={(event) => event.stopPropagation()}
          />
        ))}
      </div>
    )
  }

  return (
    <article
      className={`presentation-slide slide layout-canvas layout-${layout.pageType} layout-${slide.layout}`}
      data-id={slide.id}
      data-layout-id={layout.id}
      style={style}
      onClick={(event) => {
        if (layout.pageType === 'toc') {
          handleTocClick(event as unknown as MouseEvent<HTMLElement>)
        } else if (interactive && event.target === event.currentTarget) {
          // 点击空白区域时取消选择
          if (onSelectElements) {
            onSelectElements(new Set())
          } else {
            onSelectElement?.(null)
          }
        }
      }}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handleContainerPointerUp}
    >
      {layout.elements.map(renderElement)}
      {interactive && (
        <div
          className="layout-canvas-empty"
          aria-hidden="true"
          onClick={() => {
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
