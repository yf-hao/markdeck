import { useState } from 'react'
import type { ReusableComponent, ReusableComponentType } from '../domain/reusableComponent'
import type { PresentationTheme } from '../domain/theme'
import { ComponentEditorCanvas } from './ComponentEditorCanvas'
import { ComponentInspector } from './ComponentInspector'
import { ComponentLibraryPanel } from './ComponentLibraryPanel'

interface ComponentWorkbenchProps {
  components: ReusableComponent[]
  componentDrafts: Readonly<Record<string, ReusableComponent>>
  theme: PresentationTheme
  isProjectOpen: boolean
  onCreate: (type: ReusableComponentType) => Promise<ReusableComponent>
  onDraftChange: (component: ReusableComponent) => void
  onUpdate: (component: ReusableComponent) => Promise<void>
  onDuplicate: (id: string) => Promise<ReusableComponent>
  onDelete: (id: string) => Promise<void>
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '组件操作失败。'
}

export function ComponentWorkbench({
  components,
  componentDrafts,
  theme,
  isProjectOpen,
  onCreate,
  onDraftChange,
  onUpdate,
  onDuplicate,
  onDelete,
}: ComponentWorkbenchProps) {
  const [selectedId, setSelectedId] = useState<string | null>(components[0]?.id ?? null)
  const [selectedShapeId, setSelectedShapeId] = useState('')
  const [draftState, setDraftState] = useState<{
    id: string | null
    component: ReusableComponent | null
  }>({ id: null, component: null })
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const selectedComponent = components.find((component) => component.id === selectedId) ?? null
  const draft = draftState.id === selectedId
    ? draftState.component
    : selectedId
      ? componentDrafts[selectedId] ?? selectedComponent
      : null
  const activeShapeId = draft?.type === 'shape'
    ? draft.shapes.some((shape) => shape.id === selectedShapeId)
      ? selectedShapeId
      : draft.shapes[0]?.id ?? ''
    : ''
  const updateDraft = (component: ReusableComponent) => {
    setDraftState({ id: selectedId, component })
    onDraftChange(component)
  }

  const create = async (type: ReusableComponentType) => {
    try {
      const component = await onCreate(type)
      setSelectedId(component.id)
      setDraftState({ id: component.id, component })
      setError('')
    } catch (cause) {
      setError(getErrorMessage(cause))
    }
  }

  const duplicate = async (id: string) => {
    try {
      const component = await onDuplicate(id)
      setSelectedId(component.id)
      setDraftState({ id: component.id, component })
      setError('')
    } catch (cause) {
      setError(getErrorMessage(cause))
    }
  }

  const remove = async (id: string) => {
    try {
      await onDelete(id)
      setSelectedId(components.find((component) => component.id !== id)?.id ?? null)
      setError('')
    } catch (cause) {
      setError(getErrorMessage(cause))
    }
  }

  const save = async () => {
    if (!draft) return
    setIsSaving(true)
    try {
      await onUpdate(draft)
      setError('')
    } catch (cause) {
      setError(getErrorMessage(cause))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="component-workbench" aria-label="可复用组件工作区">
      <ComponentLibraryPanel
        components={components}
        selectedId={selectedId}
        isProjectOpen={isProjectOpen}
        onSelect={setSelectedId}
        onCreate={(type) => void create(type)}
        onDuplicate={(id) => void duplicate(id)}
        onDelete={(id) => void remove(id)}
      />
      <ComponentEditorCanvas
        component={draft}
        theme={theme}
        selectedShapeId={activeShapeId}
        onSelectShape={setSelectedShapeId}
        onShapeChange={updateDraft}
      />
      <ComponentInspector
        component={draft}
        selectedShapeId={activeShapeId}
        onSelectShape={setSelectedShapeId}
        onChange={updateDraft}
        onSave={() => void save()}
        isSaving={isSaving}
      />
      {error && <div className="component-workbench-error" role="alert">{error}</div>}
    </section>
  )
}
