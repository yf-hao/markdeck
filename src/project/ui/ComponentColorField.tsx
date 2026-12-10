import { ChevronDown } from 'lucide-react'

interface ComponentColorFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
}

export function ComponentColorField({ label, value, onChange }: ComponentColorFieldProps) {
  return (
    <span className="component-color-field">
      <span className="component-color-swatch" style={{ backgroundColor: value }} />
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  )
}
