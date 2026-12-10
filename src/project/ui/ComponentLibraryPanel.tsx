import { Copy, Plus, Trash2 } from 'lucide-react'
import type { ReusableComponent, ReusableComponentType } from '../domain/reusableComponent'

interface ComponentLibraryPanelProps {
  components: ReusableComponent[]
  selectedId: string | null
  isProjectOpen: boolean
  onSelect: (id: string) => void
  onCreate: (type: ReusableComponentType) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}

export function ComponentLibraryPanel({
  components,
  selectedId,
  isProjectOpen,
  onSelect,
  onCreate,
  onDuplicate,
  onDelete,
}: ComponentLibraryPanelProps) {
  const lists = components.filter((component) => component.type === 'list')
  const tables = components.filter((component) => component.type === 'table')

  return (
    <aside className="component-library" aria-label="组件库">
      <div className="component-library-heading">
        <strong>组件库</strong>
        <span>{components.length}</span>
      </div>
      <div className="component-create-actions">
        <button type="button" disabled={!isProjectOpen} onClick={() => onCreate('list')}><Plus size={15} /> 列表</button>
        <button type="button" disabled={!isProjectOpen} onClick={() => onCreate('table')}><Plus size={15} /> 表格</button>
      </div>
      <div className="component-library-group">
        <span>列表</span>
        {lists.map((component) => (
          <button
            type="button"
            key={component.id}
            className={selectedId === component.id ? 'selected' : ''}
            onClick={() => onSelect(component.id)}
          >
            <span className="component-type-mark">•</span>{component.name}
          </button>
        ))}
        {lists.length === 0 && <small>还没有列表模板</small>}
      </div>
      {!isProjectOpen && <small className="component-library-notice">打开或创建项目后管理组件</small>}
      <div className="component-library-group">
        <span>表格</span>
        {tables.map((component) => (
          <button
            type="button"
            key={component.id}
            className={selectedId === component.id ? 'selected' : ''}
            onClick={() => onSelect(component.id)}
          >
            <span className="component-type-mark component-type-mark-table">▦</span>{component.name}
          </button>
        ))}
        {tables.length === 0 && <small>还没有表格模板</small>}
      </div>
      {selectedId && (
        <div className="component-library-selection-actions">
          <button type="button" onClick={() => onDuplicate(selectedId)}><Copy size={14} /> 复制</button>
          <button type="button" onClick={() => onDelete(selectedId)}><Trash2 size={14} /> 删除</button>
        </div>
      )}
    </aside>
  )
}
