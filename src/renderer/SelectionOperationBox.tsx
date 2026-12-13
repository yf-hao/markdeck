import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'

export type OperationBoxHandleDirection =
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'nw'
  | 'start'
  | 'end'

export interface OperationBoxHandle {
  direction: OperationBoxHandleDirection
  label: string
  left?: string
  top?: string
}

export const rectangleOperationBoxHandles = [
  { direction: 'n', label: '上' },
  { direction: 'ne', label: '右上' },
  { direction: 'e', label: '右' },
  { direction: 'se', label: '右下' },
  { direction: 's', label: '下' },
  { direction: 'sw', label: '左下' },
  { direction: 'w', label: '左' },
  { direction: 'nw', label: '左上' },
] satisfies readonly OperationBoxHandle[]

export const lineOperationBoxHandles = [
  { direction: 'start', label: '起点' },
  { direction: 'end', label: '终点' },
] satisfies readonly OperationBoxHandle[]

interface SelectionOperationBoxProps {
  className?: string
  style?: CSSProperties
  frame?: boolean
  handles: readonly OperationBoxHandle[]
  getHandleAriaLabel: (label: string) => string
  onMovePointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void
  onHandlePointerDown: (
    direction: OperationBoxHandleDirection,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void
}

export function SelectionOperationBox({
  className = '',
  style,
  frame = true,
  handles,
  getHandleAriaLabel,
  onMovePointerDown,
  onHandlePointerDown,
}: SelectionOperationBoxProps) {
  return (
    <div
      className={`layout-operation-box${className ? ` ${className}` : ''}`}
      style={style}
      onPointerDown={onMovePointerDown}
    >
      {frame && <span className="layout-operation-box-frame" aria-hidden="true" />}
      {handles.map(({ direction, label, left, top }) => (
        <button
          key={direction}
          type="button"
          className={`layout-resize-handle layout-resize-${direction}`}
          aria-label={getHandleAriaLabel(label)}
          style={left !== undefined && top !== undefined ? {
            left,
            top,
            transform: 'translate(-50%, -50%)',
          } : undefined}
          onPointerDown={(event) => onHandlePointerDown(direction, event)}
          onClick={(event) => event.stopPropagation()}
        />
      ))}
    </div>
  )
}
