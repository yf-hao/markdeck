import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { defaultTheme } from '../domain/theme'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import { ComponentWorkbench } from './ComponentWorkbench'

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
})
