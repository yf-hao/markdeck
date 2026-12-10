import { useEffect, useRef, useState } from 'react'
import { Check, Circle, Image, MoreHorizontal, Square } from 'lucide-react'
import type { ListItemStyle } from '../domain/reusableComponent'
import { prepareListMarkerImage } from './prepareListMarkerImage'

interface ListMarkerPickerProps {
  value: ListItemStyle['marker']
  onSelect: (marker: ListItemStyle['marker'], markerImageDataUrl?: string) => void
}

const primaryMarkers = [
  { value: 'disc', label: '实心圆' },
  { value: 'circle', label: '空心圆' },
  { value: 'square', label: '方形' },
] as const

export function ListMarkerPicker({ value, onSelect }: ListMarkerPickerProps) {
  const pickerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hasAdditionalSelection = value === 'decimal' || value === 'lower-alpha' || value === 'custom-image'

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

  const handleImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setError(null)
    try {
      const markerImageDataUrl = await prepareListMarkerImage(file)
      onSelect('custom-image', markerImageDataUrl)
      setIsOpen(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '导入项目符号图片失败。')
    }
  }

  return (
    <div className="component-marker-picker" ref={pickerRef}>
      <div className="component-marker-options" role="group" aria-label="常用项目符号">
        {primaryMarkers.map((marker) => (
          <button
            type="button"
            className={value === marker.value ? 'selected' : ''}
            key={marker.value}
            aria-label={marker.label}
            aria-pressed={value === marker.value}
            onClick={() => onSelect(marker.value)}
          >
            {marker.value === 'disc' && <Circle size={14} fill="currentColor" />}
            {marker.value === 'circle' && <Circle size={14} />}
            {marker.value === 'square' && <Square size={13} fill="currentColor" />}
          </button>
        ))}
        <button
          type="button"
          className={hasAdditionalSelection ? 'selected' : ''}
          aria-label="更多项目符号"
          aria-expanded={isOpen}
          aria-controls="component-marker-menu"
          onClick={() => {
            setError(null)
            setIsOpen((open) => !open)
          }}
        >
          <MoreHorizontal size={17} />
        </button>
      </div>
      {isOpen && (
        <div className="component-marker-menu" id="component-marker-menu" aria-label="更多项目符号">
          <div className="component-marker-menu-options">
            <button
              type="button"
              className={value === 'decimal' ? 'selected' : ''}
              aria-pressed={value === 'decimal'}
              onClick={() => {
                onSelect('decimal')
                setIsOpen(false)
              }}
            >
              <span>1.</span>
              <span>数字</span>
              {value === 'decimal' && <Check size={14} />}
            </button>
            <button
              type="button"
              className={value === 'lower-alpha' ? 'selected' : ''}
              aria-pressed={value === 'lower-alpha'}
              onClick={() => {
                onSelect('lower-alpha')
                setIsOpen(false)
              }}
            >
              <span>a.</span>
              <span>小写字母</span>
              {value === 'lower-alpha' && <Check size={14} />}
            </button>
          </div>
          <label className="component-marker-import">
            <Image size={15} />
            <span>导入图片符号</span>
            <span className="component-marker-import-hint">PNG / JPG / WebP / SVG（保留格式）</span>
            <input
              type="file"
              accept="image/*,.svg"
              aria-label="导入项目符号图片"
              onChange={(event) => void handleImageChange(event)}
            />
          </label>
          {error && <p className="component-marker-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  )
}
