import { Save } from 'lucide-react'
import {
  createDefaultReusableComponent,
  type ReusableComponent,
  type ReusableComponentType,
} from '../domain/reusableComponent'
import { ListStyleEditor } from './ListStyleEditor'
import { TableStyleEditor } from './TableStyleEditor'
import { ThemedSelect, type ThemedSelectOption } from './ThemedSelect'

const componentTypeOptions: readonly ThemedSelectOption<ReusableComponentType>[] = [
  { value: 'list', label: '列表' },
  { value: 'table', label: '表格' },
]

interface ComponentInspectorProps {
  component: ReusableComponent | null
  onChange: (component: ReusableComponent) => void
  onSave: () => void
  isSaving: boolean
}

export function ComponentInspector({
  component,
  onChange,
  onSave,
  isSaving,
}: ComponentInspectorProps) {
  return (
    <aside className="component-inspector" aria-label="组件属性">
      <div className="component-inspector-heading">
        <strong>组件属性</strong>
      </div>
      {component ? (
        <>
          <label className="component-name-field">
            组件名称
            <input
              value={component.name}
              maxLength={64}
              onChange={(event) => onChange({ ...component, name: event.target.value })}
            />
          </label>
          <div className="component-type-field">
            <span>组件类型</span>
            <ThemedSelect
              ariaLabel="组件类型"
              value={component.type}
              options={componentTypeOptions}
              onValueChange={(type) => {
                if (type === component.type) return
                onChange(createDefaultReusableComponent(
                  type,
                  component.id,
                  component.name.trim() || (type === 'list' ? '列表模板' : '表格模板'),
                ))
              }}
            />
          </div>
          <div className="component-style-section">
            <strong>{component.type === 'list' ? '列表项样式' : '表格样式'}</strong>
            {component.type === 'list'
              ? <ListStyleEditor component={component} onChange={onChange} />
              : <TableStyleEditor component={component} onChange={onChange} />}
          </div>
          <button
            type="button"
            className="button button-primary component-save-button"
            disabled={isSaving}
            onClick={onSave}
          >
            <Save size={15} /> {isSaving ? '保存中…' : '保存组件'}
          </button>
        </>
      ) : (
        <p className="component-inspector-empty">选择一个组件以编辑名称和样式。</p>
      )}
    </aside>
  )
}
