import { ChevronDown } from 'lucide-react'
import { useEffect, useRef } from 'react'

interface ComponentColorFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  allowTransparent?: boolean
}

export function ComponentColorField({
  label,
  value,
  onChange,
  allowTransparent = false,
}: ComponentColorFieldProps) {
  const lastColor = useRef(value === 'transparent' ? '#ffffff' : value)
  useEffect(() => {
    if (value !== 'transparent') lastColor.current = value
  }, [value])
  const isTransparent = allowTransparent && value === 'transparent'

  return (
    <span className="component-color-field">
      <span
        className={`component-color-swatch${isTransparent ? ' is-transparent' : ''}`}
        style={{ backgroundColor: isTransparent ? undefined : value }}
      />
      <input
        type="color"
        aria-label={label}
        value={isTransparent ? '#ffffff' : value}
        onChange={(event) => onChange(event.target.value)}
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
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  )
}
