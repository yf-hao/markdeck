import { useState } from 'react'
import { Lock, Unlock } from 'lucide-react'
import type { ThemeElement } from '../domain/theme'

interface LockedElementsToolProps {
  elements: readonly ThemeElement[]
  onSelect: (elementId: string) => void
  onUnlock: (elementId: string) => void
}

export function LockedElementsTool({ elements, onSelect, onUnlock }: LockedElementsToolProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="locked-elements-tool">
      <button
        type="button"
        className={`preview-tool-button${isOpen ? ' active' : ''}`}
        aria-label={`已锁定组件，${elements.length} 个`}
        aria-expanded={isOpen}
        aria-controls="locked-elements-popover"
        title={`已锁定组件（${elements.length}）`}
        onClick={() => setIsOpen((open) => !open)}
      >
        <Lock size={16} />
        <span className="preview-tool-count">{elements.length}</span>
      </button>
      {isOpen && (
        <section className="locked-elements-popover" id="locked-elements-popover" aria-label="已锁定组件">
          <h3>已锁定组件</h3>
          {elements.length === 0 ? (
            <p className="locked-elements-empty">当前布局没有已锁定组件。</p>
          ) : (
            <ul>
              {elements.map((element) => (
                <li key={element.id}>
                  <button
                    type="button"
                    className="locked-element-open"
                    aria-label={`查看${element.name}属性`}
                    onClick={() => {
                      onSelect(element.id)
                      setIsOpen(false)
                    }}
                  >
                    <Lock size={13} />
                    <span>{element.name}</span>
                  </button>
                  <button
                    type="button"
                    className="inspector-lock-button is-locked"
                    aria-label={`解锁${element.name}`}
                    title={`解锁${element.name}`}
                    onClick={() => onUnlock(element.id)}
                  >
                    <Unlock size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
