import * as Slider from '@radix-ui/react-slider'

interface ComponentRangeFieldProps {
  label: string
  value: number
  min: number
  max: number
  title: string
  onChange: (value: number) => void
}

export function ComponentRangeField({
  label,
  value,
  min,
  max,
  title,
  onChange,
}: ComponentRangeFieldProps) {
  const formattedValue = value > 0 ? `+${value}` : `${value}`

  return (
    <label className="component-style-row component-range-row">
      <span>{label}</span>
      <span className="component-range-field">
        <Slider.Root
          className="component-range-slider"
          aria-label={label}
          title={title}
          min={min}
          max={max}
          step={1}
          value={[value]}
          onValueChange={([nextValue]) => {
            if (nextValue !== undefined) onChange(nextValue)
          }}
        >
          <Slider.Track className="component-range-track">
            <Slider.Range className="component-range-range" />
          </Slider.Track>
          <Slider.Thumb className="component-range-thumb" />
        </Slider.Root>
        <output>{formattedValue} px</output>
      </span>
    </label>
  )
}
