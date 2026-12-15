export function formatNumericInput(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : ''
}
