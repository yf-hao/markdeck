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
