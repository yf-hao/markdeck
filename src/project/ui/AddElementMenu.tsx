import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

interface AddElementMenuProps {
  ariaLabel: string
  icon: ReactNode
  children: (closeMenu: () => void) => ReactNode
}

export function AddElementMenu({ ariaLabel, icon, children }: AddElementMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const closeMenu = () => setIsOpen(false)

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        className="button button-secondary add-rectangle-button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        {icon}
        <ChevronDown size={13} />
      </button>
      {isOpen && (
        <div className="layout-more-menu layout-add-element-menu" role="menu">
          {children(closeMenu)}
        </div>
      )}
    </div>
  )
}
