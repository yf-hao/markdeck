export type BuiltInListMarkerShape = 'disc' | 'circle' | 'square'

export function getBuiltInListMarkerSvgDataUrl(
  marker: BuiltInListMarkerShape,
  color: string,
): string {
  const shape = marker === 'disc'
    ? `<circle cx="12" cy="12" r="8" fill="${color}"/>`
    : marker === 'circle'
      ? `<circle cx="12" cy="12" r="7" fill="none" stroke="${color}" stroke-width="3"/>`
      : `<rect x="4" y="4" width="16" height="16" rx="1" fill="${color}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${shape}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
