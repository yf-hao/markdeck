import type { TableComponent, TableRowStyle } from '../domain/reusableComponent'
import { ComponentColorField } from './ComponentColorField'

interface TableStyleEditorProps {
  component: TableComponent
  onChange: (component: TableComponent) => void
}

export function TableStyleEditor({ component, onChange }: TableStyleEditorProps) {
  const firstBodyStyle = component.bodyRowStyles[0]
  const secondBodyStyle = component.bodyRowStyles[1]

  return (
    <div className="component-style-fields">
      <label className="component-style-row">
        <span>表头底色</span>
        <ComponentColorField
          label="表头底色"
          value={component.headerStyle.backgroundColor}
          allowTransparent
          onChange={(backgroundColor) => onChange({
            ...component,
            headerStyle: { ...component.headerStyle, backgroundColor },
          })}
        />
      </label>
      <label className="component-style-row">
        <span>表头文字颜色</span>
        <ComponentColorField
          label="表头文字颜色"
          value={component.headerStyle.textColor}
          onChange={(textColor) => onChange({
            ...component,
            headerStyle: { ...component.headerStyle, textColor },
          })}
        />
      </label>
      <label className="component-style-row">
        <span>正文底色</span>
        <ComponentColorField
          label="正文底色"
          value={firstBodyStyle.backgroundColor}
          allowTransparent
          onChange={(backgroundColor) => onChange({
            ...component,
            bodyRowStyles: component.bodyRowStyles.length === 2
              ? [{ ...firstBodyStyle, backgroundColor }, component.bodyRowStyles[1]]
              : [{ ...firstBodyStyle, backgroundColor }],
          })}
        />
      </label>
      <label className="component-style-row">
        <span>正文文字颜色</span>
        <ComponentColorField
          label="正文文字颜色"
          value={firstBodyStyle.textColor}
          onChange={(textColor) => onChange({
            ...component,
            bodyRowStyles: component.bodyRowStyles.length === 2
              ? [{ ...firstBodyStyle, textColor }, component.bodyRowStyles[1]]
              : [{ ...firstBodyStyle, textColor }],
          })}
        />
      </label>
      <label className="component-toggle-field">
        <input
          type="checkbox"
          checked={secondBodyStyle !== undefined}
          onChange={(event) => onChange({
            ...component,
            bodyRowStyles: event.target.checked
              ? [firstBodyStyle, { ...firstBodyStyle, backgroundColor: '#f4f7fb' }]
              : [firstBodyStyle],
          })}
        />
        交替两种正文行样式
      </label>
      {secondBodyStyle && (
        <label className="component-style-row">
          <span>偶数行底色</span>
          <ComponentColorField
            label="偶数行底色"
            value={secondBodyStyle.backgroundColor}
            allowTransparent
            onChange={(backgroundColor) => onChange({
              ...component,
              bodyRowStyles: [
                firstBodyStyle,
                { ...secondBodyStyle, backgroundColor },
              ],
            })}
          />
        </label>
      )}
      <span className="component-field-note">
        <TableRowStyleHelp style={firstBodyStyle} />
      </span>
    </div>
  )
}

function TableRowStyleHelp({ style }: { style: TableRowStyle }) {
  return <>{style.paddingX}px 水平内边距 · {style.paddingY}px 垂直内边距</>
}
