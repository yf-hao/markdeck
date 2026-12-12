import { lazy, Suspense, useEffect, useRef, useState } from 'react'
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
  onChange: (color: string, opacity: number) => void
}

export function ThemeColorPicker({ label, color, opacity, onChange }: ThemeColorPickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const hsva = { ...hexToHsva(color), a: opacity / 100 }
  const rgbaColor = hsvaToRgbaString(hsva)

  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setIsOpen(false)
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

  return (
    <div className="inspector-color-picker" ref={pickerRef}>
      <button
        type="button"
        className="inspector-color-control"
        aria-label={`${label}选择器`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className="inspector-color-swatch">
          <span style={{ backgroundColor: rgbaColor }} />
        </span>
        <code>{color.toUpperCase()}</code>
        <span className="inspector-color-opacity">{opacity}%</span>
        <ChevronDown size={14} />
      </button>
      {isOpen && (
        <div className="theme-color-picker-popover" role="dialog" aria-label={`${label}颜色选择器`}>
          <Suspense fallback={<div className="color-picker-loading" role="status">正在加载拾色器…</div>}>
            <LazySketch
              width={190}
              color={hsva}
              onChange={(result) => onChange(result.hex, Math.round(result.hsva.a * 100))}
            />
          </Suspense>
        </div>
      )}
    </div>
  )
}
