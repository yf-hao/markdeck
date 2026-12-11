import type { TableRowStyle, TableComponent } from '../../project/domain/reusableComponent'
import { toCanvasLength } from './canvasUnits'

function getCellRules(selector: string, style: TableRowStyle): string {
  const fontWeight = style.fontWeight === 'medium' ? 500 : style.fontWeight
  return `${selector}{background-color:${style.backgroundColor};color:${style.textColor};border-color:${style.borderColor};font-size:${toCanvasLength(style.fontSize)};font-weight:${fontWeight};padding:${toCanvasLength(style.paddingY)} ${toCanvasLength(style.paddingX)}}`
}

export function renderTableComponent(component: TableComponent, selector: string): string {
  const tableSelector = `${selector}>table`
  const headerSelector = `${tableSelector}>thead>tr>th`
  const bodyRowSelector = `${tableSelector}>tbody>tr`
  let styles = `${tableSelector}{width:100%;border-collapse:collapse}
${getCellRules(headerSelector, component.headerStyle)}
${headerSelector}{border-style:solid;border-width:${toCanvasLength(1)}}`
  component.bodyRowStyles.forEach((style, index) => {
    const rowSelector = component.bodyRowStyles.length === 1
      ? bodyRowSelector
      : `${bodyRowSelector}:nth-child(${index === 0 ? 'odd' : 'even'})`
    styles += `\n${getCellRules(`${rowSelector}>td`, style)}\n${rowSelector}>td{border-style:solid;border-width:${toCanvasLength(1)}}`
  })
  return styles
}
