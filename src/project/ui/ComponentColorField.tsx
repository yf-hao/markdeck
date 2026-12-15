import { useEffect, useRef } from 'react'
import { ThemeColorPicker } from './ThemeColorPicker'

interface ComponentColorFieldProps {
  label: string
  value: string
  onChange: (value: string, opacity?: number) => void
  allowTransparent?: boolean
  allowAlpha?: boolean
  opacity?: number
}

export function ComponentColorField({
  label,
  value,
  onChange,
  allowTransparent = false,
  allowAlpha = false,
  opacity = 100,
}: ComponentColorFieldProps) {
  const lastColor = useRef(value === 'transparent' ? '#ffffff' : value)
  useEffect(() => {
    if (value !== 'transparent') lastColor.current = value
  }, [value])
  const isTransparent = allowTransparent && value === 'transparent'

  return (
    <div className="component-color-field">
      <ThemeColorPicker
        label={label}
        color={isTransparent ? '#ffffff' : value}
        opacity={allowAlpha ? opacity : 100}
        disableAlpha={!allowAlpha}
        transparent={isTransparent}
        onChange={(color, nextOpacity) => onChange(color, allowAlpha ? nextOpacity : undefined)}
      />
      {allowTransparent && (
        <button
          type="button"
          className="component-color-transparent-toggle"
          aria-label={isTransparent ? `恢复${label}颜色` : `将${label}设为透明`}
          title={isTransparent ? '恢复上次颜色' : '设为透明'}
          onClick={() => onChange(isTransparent ? lastColor.current : 'transparent')}
        >
          {isTransparent ? '不透明' : '透明'}
        </button>
      )}
    </div>
  )
}
