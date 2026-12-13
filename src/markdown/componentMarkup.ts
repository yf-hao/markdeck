import type { ReusableComponent } from '../project/domain/reusableComponent'

export function wrapInComponentDirective(
  component: Pick<ReusableComponent, 'id' | 'type'>,
  content: string,
): string {
  let longestFence = 2
  for (const match of content.matchAll(/^ {0,3}(:{3,})/gm)) {
    longestFence = Math.max(longestFence, match[1]?.length ?? 0)
  }
  const fence = ':'.repeat(longestFence + 1)
  return `${fence}component{type="${component.type}" id="${component.id}"}\n${content}\n${fence}`
}

export function wrapInInlineShapeDirective(
  component: Pick<ReusableComponent, 'id' | 'type'>,
  content: string,
): string {
  if (component.type !== 'shape') {
    throw new Error('只有形状组合可以应用到行内文字。')
  }
  return `:component[${content}]{type="shape" id="${component.id}"}`
}

export function shouldApplyShapeComponentInline(
  component: Pick<ReusableComponent, 'type'>,
  content: string,
  isSingleLine: boolean,
): boolean {
  return component.type === 'shape'
    && isSingleLine
    && !/^\s{0,3}(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|`{3,}|~{3,})/.test(content)
}
