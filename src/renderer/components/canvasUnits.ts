export function toCanvasLength(value: number): string {
  return `${Number((value / 1280 * 100).toFixed(6))}cqw`
}
