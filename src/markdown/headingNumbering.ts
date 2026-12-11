import type { Plugin } from 'unified'

interface MarkdownNode {
  type: string
  children?: unknown[]
}

export function formatHeadingNumber(number: string): string {
  return number.includes('.') ? `${number} ` : `${number}. `
}

export class HeadingNumbering {
  private counters: number[] = []

  next(depth: number): string {
    if (!Number.isInteger(depth) || depth < 1 || depth > 6) {
      throw new RangeError(`标题深度必须介于 1 和 6 之间：${depth}`)
    }

    if (this.counters.length >= depth) this.counters.length = depth
    while (this.counters.length < depth - 1) this.counters.push(1)
    if (this.counters.length === depth - 1) this.counters.push(0)
    this.counters[depth - 1] = (this.counters[depth - 1] ?? 0) + 1

    return this.counters.join('.')
  }
}

export function remarkNumberHeadings(
  numbers: readonly (string | undefined)[],
): Plugin<[], MarkdownNode, MarkdownNode> {
  return () => (tree) => {
    let headingIndex = 0
    for (const child of tree.children ?? []) {
      if (typeof child !== 'object' || child === null || !('type' in child)) continue
      if (child.type !== 'heading') continue
      const number = numbers[headingIndex++]
      if (!('children' in child) || !Array.isArray(child.children)) continue
      if (number) child.children.unshift({ type: 'text', value: formatHeadingNumber(number) })
    }
  }
}
