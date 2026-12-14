export function updateContentBlockSelection(
  current: ReadonlySet<string>,
  blockId: string,
  additive: boolean,
): Set<string> {
  const next = new Set(additive ? current : [])
  if (additive && next.has(blockId)) next.delete(blockId)
  else next.add(blockId)
  return next
}

export function updateMotionTargetSelection(
  current: { slideId: string | null; ids: ReadonlySet<string> },
  slideId: string | null,
  blockId: string,
  additive: boolean,
): { slideId: string | null; ids: Set<string> } {
  const currentIds = current.slideId === slideId ? current.ids : new Set<string>()
  return {
    slideId,
    ids: updateContentBlockSelection(currentIds, blockId, additive),
  }
}
