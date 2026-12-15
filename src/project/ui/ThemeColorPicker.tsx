import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { hexToHsva, hsvaToRgbaString } from '@uiw/color-convert'

const LazySketch = lazy(async () => {
  const { Sketch } = await import('@uiw/react-color')
  return { default: Sketch }
})

interface ThemeColorPickerProps {
  label: string
  color: string
  opacity: number
  disableAlpha?: boolean
  transparent?: boolean
  onChange: (color: string, opacity: number) => void
}

export function ThemeColorPicker({
  label,
  color,
  opacity,
  disableAlpha = false,
  transparent = false,
  onChange,
}: ThemeColorPickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [popoverPosition, setPopoverPosition] = useState({ left: 0, top: 0 })
  const hsva = { ...hexToHsva(color), a: disableAlpha ? 1 : opacity / 100 }
  const rgbaColor = hsvaToRgbaString(hsva)

  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!pickerRef.current?.contains(target) && !popoverRef.current?.contains(target)) setIsOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  useLayoutEffect(() => {
    if (!isOpen) return

    const updatePosition = () => {
      const trigger = triggerRef.current
      const popover = popoverRef.current
      if (!trigger || !popover) return

      const triggerRect = trigger.getBoundingClientRect()
      const popoverRect = popover.getBoundingClientRect()
      const margin = 8
      const gap = 6
      const left = Math.max(
        margin,
        Math.min(triggerRect.left, window.innerWidth - popoverRect.width - margin),
      )
      const below = triggerRect.bottom + gap
      const top = below + popoverRect.height <= window.innerHeight - margin
        ? below
        : Math.max(margin, triggerRect.top - popoverRect.height - gap)

      setPopoverPosition((current) => (
        current.left === left && current.top === top ? current : { left, top }
      ))
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    const observer = popoverRef.current
      ? new ResizeObserver(updatePosition)
      : undefined
    if (popoverRef.current) observer?.observe(popoverRef.current)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      observer?.disconnect()
    }
  }, [isOpen])

  return (
    <div className="inspector-color-picker" ref={pickerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="inspector-color-control"
        aria-label={`${label}选择器`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className={`inspector-color-swatch${transparent ? ' is-transparent' : ''}`}>
          <span style={{ backgroundColor: transparent ? undefined : rgbaColor }} />
        </span>
        <code>{color.toUpperCase()}</code>
        {!disableAlpha && <span className="inspector-color-opacity">{opacity}%</span>}
        <ChevronDown size={14} />
      </button>
      {isOpen && createPortal(
        <div
          className="theme-color-picker-popover"
          ref={popoverRef}
          style={popoverPosition}
          role="dialog"
          aria-label={`${label}颜色选择器`}
        >
          <Suspense fallback={<div className="color-picker-loading" role="status">正在加载拾色器…</div>}>
            <LazySketch
              width={190}
              color={hsva}
              disableAlpha={disableAlpha}
              onChange={(result) => onChange(
                result.hex,
                disableAlpha ? 100 : Math.round(result.hsva.a * 100),
              )}
            />
          </Suspense>
        </div>,
        document.body,
      )}
    </div>
  )
}
