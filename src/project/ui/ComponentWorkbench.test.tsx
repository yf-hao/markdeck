import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultTheme } from '../domain/theme'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import { ComponentWorkbench } from './ComponentWorkbench'

function renderWorkbenchMarkup() {
  const component = createDefaultReusableComponent('list', 'shared-list', '共享列表')
  if (component.type !== 'list') throw new Error('Expected a list component.')

  return renderToStaticMarkup(
    <ComponentWorkbench
      components={[component]}
      componentDrafts={{}}
      theme={defaultTheme}
      isProjectOpen
      onCreate={async () => component}
      onDraftChange={() => {}}
      onUpdate={async () => {}}
      onDuplicate={async () => component}
      onDelete={async () => {}}
    />,
  )
}

describe('ComponentWorkbench', () => {
  it('uses the unsaved list draft for its live preview', () => {
    const savedComponent = createDefaultReusableComponent('list', 'shared-list', '共享列表')
    if (savedComponent.type !== 'list') throw new Error('Expected a list component.')
    const draftComponent = {
      ...savedComponent,
      itemStyle: { ...savedComponent.itemStyle, itemSpacing: 48 },
    }

    const markup = renderToStaticMarkup(
      <ComponentWorkbench
        components={[savedComponent]}
        componentDrafts={{ [savedComponent.id]: draftComponent }}
        theme={defaultTheme}
        isProjectOpen
        onCreate={async () => draftComponent}
        onDraftChange={() => {}}
        onUpdate={async () => {}}
        onDuplicate={async () => draftComponent}
        onDelete={async () => {}}
      />,
    )

    expect(markup).toContain('margin-bottom:3.75cqw')
  })

  it('places a plus action in each component type heading', () => {
    const markup = renderWorkbenchMarkup()

    expect(markup).toContain('aria-label="新建列表模板"')
    expect(markup).toContain('aria-label="新建表格模板"')
    expect(markup).toContain('aria-label="新建形状组合"')
    expect(markup).not.toContain('component-create-actions')
  })
})
