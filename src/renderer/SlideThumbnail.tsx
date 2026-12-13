import { useEffect, useRef, useState } from 'react'
import type { Presentation, Slide } from '../core/model'
import type { PresentationTheme } from '../project/domain/theme'
import type { ReusableComponent } from '../project/domain/reusableComponent'
import type { ShapeGraphicDocument } from '../project/domain/shapeGraphic'
import { SlideView } from './SlideView'

interface SlideThumbnailProps {
  slide: Slide
  index: number
  label: string
  selected: boolean
  presentation: Presentation
  theme: PresentationTheme
  assets?: Record<string, string>
  components: ReusableComponent[]
  shapeGraphics?: ShapeGraphicDocument
  onSelect: () => void
}

const canvasWidth = 900

export function SlideThumbnail({
  slide,
  index,
  label,
  selected,
  presentation,
  theme,
  assets,
  components,
  shapeGraphics,
  onSelect,
}: SlideThumbnailProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return

    const resizeObserver = new ResizeObserver(([entry]) => {
      if (entry) setScale(entry.contentRect.width / canvasWidth)
    })
    resizeObserver.observe(frame)

    const list = frame.closest<HTMLElement>('.slide-thumbnail-list')
    const visibilityObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setIsVisible(true)
        visibilityObserver.disconnect()
      }
    }, { root: list, rootMargin: '120px' })
    visibilityObserver.observe(frame)

    return () => {
      resizeObserver.disconnect()
      visibilityObserver.disconnect()
    }
  }, [])

  return (
    <div
      className={`slide-thumbnail-card${selected ? ' selected' : ''}`}
      role="button"
      aria-label={`选择第 ${index + 1} 页：${label}`}
      aria-pressed={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
    >
      <div className="slide-thumbnail-frame" ref={frameRef}>
        {isVisible && scale > 0 && (
          <div className="slide-thumbnail-render" aria-hidden="true" inert style={{ transform: `scale(${scale})` }}>
            <SlideView
              slide={slide}
              presentation={presentation}
              theme={theme}
              assets={assets}
              components={components}
              shapeGraphicInstances={shapeGraphics?.slides[slide.id]?.instances}
            />
          </div>
        )}
      </div>
      <div className="slide-thumbnail-caption">
        <span className="slide-number">{String(index + 1).padStart(2, '0')}</span>
        <span title={label}>{label}</span>
      </div>
    </div>
  )
}
