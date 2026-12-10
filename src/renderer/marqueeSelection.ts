import type { ThemeElement } from '../project/domain/theme'

export interface MarqueeBounds {
  left: number
  top: number
  right: number
  bottom: number
}

export function getMarqueeSelection(
  elements: ThemeElement[],
  bounds: MarqueeBounds,
): Set<string> {
  return new Set(elements
    .filter((element) => {
      if (element.locked) return false
      if (element.x === 0 && element.y === 0 && element.width === 100 && element.height === 100) return false
      return element.x <= bounds.right
        && element.x + element.width >= bounds.left
        && element.y <= bounds.bottom
        && element.y + element.height >= bounds.top
    })
    .map((element) => element.id))
}
