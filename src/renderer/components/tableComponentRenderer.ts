import type { TableRowStyle, TableComponent } from '../../project/domain/reusableComponent'

function getCellRules(selector: string, style: TableRowStyle): string {
  const fontWeight = style.fontWeight === 'medium' ? 500 : style.fontWeight
  return `${selector}{background-color:${style.backgroundColor};color:${style.textColor};border-color:${style.borderColor};font-size:${style.fontSize}px;font-weight:${fontWeight};padding:${style.paddingY}px ${style.paddingX}px}`
}

export function renderTableComponent(component: TableComponent, selector: string): string {
  const tableSelector = `${selector}>table`
  const headerSelector = `${tableSelector}>thead>tr>th`
  const bodyRowSelector = `${tableSelector}>tbody>tr`
  let styles = `${tableSelector}{width:100%;border-collapse:collapse}
${getCellRules(headerSelector, component.headerStyle)}
${headerSelector}{border-style:solid;border-width:1px}`
  component.bodyRowStyles.forEach((style, index) => {
    const rowSelector = component.bodyRowStyles.length === 1
      ? bodyRowSelector
      : `${bodyRowSelector}:nth-child(${index === 0 ? 'odd' : 'even'})`
    styles += `\n${getCellRules(`${rowSelector}>td`, style)}\n${rowSelector}>td{border-style:solid;border-width:1px}`
  })
  return styles
}
