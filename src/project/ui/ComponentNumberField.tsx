interface ComponentNumberFieldProps {
  label: string
  value: number
  min: number
  max?: number
  unit?: string
  onChange: (value: number) => void
}

export function ComponentNumberField({
  label,
  value,
  min,
  max,
  unit = 'px',
  onChange,
}: ComponentNumberFieldProps) {
  return (
    <label className="component-style-row">
      <span>{label}</span>
      <span className="component-number-field">
        <input
          type="number"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span>{unit}</span>
      </span>
    </label>
  )
}
