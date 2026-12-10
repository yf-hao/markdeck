interface ComponentNumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

export function ComponentNumberField({
  label,
  value,
  min,
  max,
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
        <span>px</span>
      </span>
    </label>
  )
}
