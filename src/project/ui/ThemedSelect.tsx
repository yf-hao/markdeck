import { useRef, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'

export interface ThemedSelectOption<Value extends string> {
  value: Value
  label: string
}

interface ThemedSelectProps<Value extends string> {
  ariaLabel: string
  value: Value | ''
  options: readonly ThemedSelectOption<Value>[]
  onValueChange: (value: Value) => void
  placeholder?: string
  disabled?: boolean
  contentClassName?: string
}

export function ThemedSelect<Value extends string>({
  ariaLabel,
  value,
  options,
  onValueChange,
  placeholder,
  disabled = false,
  contentClassName,
}: ThemedSelectProps<Value>) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [portalContainer, setPortalContainer] = useState<HTMLElement>()

  return (
    <Select.Root
      open={open}
      disabled={disabled}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setPortalContainer(triggerRef.current?.closest<HTMLElement>('.app-shell') ?? undefined)
        }
        setOpen(nextOpen)
      }}
      value={value}
      onValueChange={(nextValue) => {
        const option = options.find((item) => item.value === nextValue)
        if (option) onValueChange(option.value)
      }}
    >
      <Select.Trigger ref={triggerRef} className="inspector-select-trigger" aria-label={ariaLabel} disabled={disabled}>
        <Select.Value placeholder={placeholder} />
        <Select.Icon className="inspector-select-icon"><ChevronDown size={14} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={portalContainer}>
        <Select.Content
          className={contentClassName
            ? `inspector-select-content ${contentClassName}`
            : 'inspector-select-content'}
          position="popper"
          sideOffset={4}
          collisionPadding={8}
        >
          <Select.Viewport className="inspector-select-viewport">
            {options.map((option) => (
              <Select.Item
                className="inspector-select-item"
                key={option.value}
                value={option.value}
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="inspector-select-indicator">
                  <Check size={14} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}
