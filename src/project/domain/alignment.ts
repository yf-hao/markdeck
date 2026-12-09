import type { ThemeElement } from './theme'

export interface AlignmentResult {
  x?: number
  y?: number
  width?: number
  height?: number
}

/**
 * 对齐多个元素
 */
export function alignElements(
  elements: ThemeElement[],
  alignment: 'left' | 'right' | 'top' | 'bottom' | 'center-h' | 'center-v',
): Map<string, AlignmentResult> {
  if (elements.length < 2) return new Map()

  const result = new Map<string, AlignmentResult>()

  switch (alignment) {
    case 'left': {
      const leftmost = Math.min(...elements.map((e) => e.x))
      elements.forEach((element) => {
        result.set(element.id, { x: leftmost })
      })
      break
    }
    case 'right': {
      const rightmost = Math.max(...elements.map((e) => e.x + e.width))
      elements.forEach((element) => {
        result.set(element.id, { x: rightmost - element.width })
      })
      break
    }
    case 'top': {
      const topmost = Math.min(...elements.map((e) => e.y))
      elements.forEach((element) => {
        result.set(element.id, { y: topmost })
      })
      break
    }
    case 'bottom': {
      const bottommost = Math.max(...elements.map((e) => e.y + e.height))
      elements.forEach((element) => {
        result.set(element.id, { y: bottommost - element.height })
      })
      break
    }
    case 'center-h': {
      const leftmost = Math.min(...elements.map((e) => e.x))
      const rightmost = Math.max(...elements.map((e) => e.x + e.width))
      const center = (leftmost + rightmost) / 2
      elements.forEach((element) => {
        result.set(element.id, { x: center - element.width / 2 })
      })
      break
    }
    case 'center-v': {
      const topmost = Math.min(...elements.map((e) => e.y))
      const bottommost = Math.max(...elements.map((e) => e.y + e.height))
      const center = (topmost + bottommost) / 2
      elements.forEach((element) => {
        result.set(element.id, { y: center - element.height / 2 })
      })
      break
    }
  }

  return result
}

/**
 * 分布多个元素
 */
export function distributeElements(
  elements: ThemeElement[],
  distribution: 'horizontal' | 'vertical',
): Map<string, AlignmentResult> {
  if (elements.length < 3) return new Map()

  const result = new Map<string, AlignmentResult>()
  const sorted = [...elements]

  if (distribution === 'horizontal') {
    sorted.sort((a, b) => a.x - b.x)
    const leftmost = sorted[0]!.x
    const rightmost = sorted[sorted.length - 1]!.x + sorted[sorted.length - 1]!.width
    const totalSpacing = rightmost - leftmost
    const totalElementWidth = sorted.reduce((sum, e) => sum + e.width, 0)
    const gaps = sorted.length - 1
    const spacing = (totalSpacing - totalElementWidth) / gaps

    let currentX = leftmost
    sorted.forEach((element) => {
      result.set(element.id, { x: currentX })
      currentX += element.width + spacing
    })
  } else {
    sorted.sort((a, b) => a.y - b.y)
    const topmost = sorted[0]!.y
    const bottommost = sorted[sorted.length - 1]!.y + sorted[sorted.length - 1]!.height
    const totalSpacing = bottommost - topmost
    const totalElementHeight = sorted.reduce((sum, e) => sum + e.height, 0)
    const gaps = sorted.length - 1
    const spacing = (totalSpacing - totalElementHeight) / gaps

    let currentY = topmost
    sorted.forEach((element) => {
      result.set(element.id, { y: currentY })
      currentY += element.height + spacing
    })
  }

  return result
}
