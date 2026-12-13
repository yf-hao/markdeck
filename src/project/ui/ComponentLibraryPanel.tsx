import { Copy, Plus, Shapes, Trash2 } from 'lucide-react'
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
  const shapeGroups = components.filter((component) => component.type === 'shape')

  return (
    <aside className="component-library" aria-label="组件库">
      <div className="component-library-heading">
        <strong>组件库</strong>
        <span>{components.length}</span>
      </div>
      <div className="component-library-group">
        <div className="component-library-group-heading">
          <span>列表</span>
          <button
            type="button"
            className="icon-button"
            title="新建列表模板"
            aria-label="新建列表模板"
            disabled={!isProjectOpen}
            onClick={() => onCreate('list')}
          >
            <Plus size={14} />
          </button>
        </div>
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
        <div className="component-library-group-heading">
          <span>表格</span>
          <button
            type="button"
            className="icon-button"
            title="新建表格模板"
            aria-label="新建表格模板"
            disabled={!isProjectOpen}
            onClick={() => onCreate('table')}
          >
            <Plus size={14} />
          </button>
        </div>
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
      <div className="component-library-group">
        <div className="component-library-group-heading">
          <span>形状组合</span>
          <button
            type="button"
            className="icon-button"
            title="新建形状组合"
            aria-label="新建形状组合"
            disabled={!isProjectOpen}
            onClick={() => onCreate('shape')}
          >
            <Plus size={14} />
          </button>
        </div>
        {shapeGroups.map((component) => (
          <button
            type="button"
            key={component.id}
            className={selectedId === component.id ? 'selected' : ''}
            onClick={() => onSelect(component.id)}
          >
            <Shapes size={14} className="component-type-mark" />{component.name}
          </button>
        ))}
        {shapeGroups.length === 0 && <small>还没有形状组合</small>}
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
