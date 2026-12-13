const slideAnchorPattern = /<!--\s*markdeck:slide-id\s+([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\s*-->/i

export function getSlideAnchorId(source: string): string | undefined {
  return source.match(slideAnchorPattern)?.[1]
}

export function hasSlideAnchorNear(source: string, position: number, id: string): boolean {
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`<!--\\s*markdeck:slide-id\\s+${escapedId}\\s*-->`, 'i')
  return pattern.test(source.slice(Math.max(0, position - 100), Math.min(source.length, position + 100)))
}

export function insertSlideAnchor(source: string, position: number, id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error('幻灯片锚点 ID 无效。')
  }
  if (hasSlideAnchorNear(source, position, id)) return source
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  return `${source.slice(0, position)}<!-- markdeck:slide-id ${id} -->${newline}${source.slice(position)}`
}
