import { describe, expect, it, vi } from 'vitest'
import type { ComponentRepository } from '../domain/componentRepository'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import {
  createReusableComponent,
  duplicateReusableComponent,
  deleteReusableComponent,
  saveShapeComponentFromDecoration,
  saveNewReusableComponent,
  updateReusableComponent,
} from './componentUseCases'

function makeRepository(seed: ReturnType<typeof createDefaultReusableComponent>[] = []) {
  const components = new Map(seed.map((component) => [component.id, component]))
  const repository: ComponentRepository = {
    list: vi.fn(async () => [...components.values()]),
    get: vi.fn(async (id) => components.get(id) ?? null),
    save: vi.fn(async (component) => { components.set(component.id, component) }),
    delete: vi.fn(async (id) => { components.delete(id) }),
  }
  return { repository, components }
}

describe('component use cases', () => {
  it('creates normalized components and prevents duplicate names', async () => {
    const existing = createDefaultReusableComponent('list', 'existing', '圆点列表')
    const { repository } = makeRepository([existing])

    const created = await createReusableComponent(repository, 'table', '浅色表格', () => 'table-1')

    expect(created.type).toBe('table')
    await expect(createReusableComponent(repository, 'list', '圆点列表', () => 'list-2'))
      .rejects.toThrow('已存在')
  })

  it('saves a configured shape component as a new reusable component', async () => {
    const shape = createDefaultReusableComponent('shape', 'shape-1', '强调边框')
    const { repository } = makeRepository()

    await expect(saveNewReusableComponent(repository, shape)).resolves.toEqual(shape)
    expect(await repository.get(shape.id)).toEqual(shape)
  })

  it('converts an existing rectangle decoration into a uniquely named shape component', async () => {
    const existing = createDefaultReusableComponent('shape', 'shape-1', '形状组合 1')
    const { repository } = makeRepository([existing])

    const component = await saveShapeComponentFromDecoration(repository, {
      color: '#123456',
      opacity: 42,
      layout: {
        offsetX: 4,
        offsetY: 2,
        widthPercent: 90,
        minHeightPercent: 20,
        paddingEm: 0.75,
      },
    }, () => 'shape-2')

    expect(component).toMatchObject({
      id: 'shape-2',
      name: '形状组合 2',
      layout: { offsetX: 4, paddingEm: 0.75 },
      shapes: [{ type: 'rectangle', fillColor: '#123456', fillOpacity: 42 }],
    })
    expect(await repository.get(component.id)).toEqual(component)
  })

  it('duplicates a component with a fresh stable id and available name', async () => {
    const source = createDefaultReusableComponent('list', 'source-list', '圆点列表')
    const { repository } = makeRepository([source])

    const duplicate = await duplicateReusableComponent(repository, source.id, () => 'copy-list')

    expect(duplicate).toMatchObject({ id: 'copy-list', name: '圆点列表 副本', type: 'list' })
    expect(repository.save).toHaveBeenCalledWith(duplicate)
  })

  it('preserves the id when updating a component and rejects missing ids', async () => {
    const source = createDefaultReusableComponent('list', 'source-list', '圆点列表')
    const { repository } = makeRepository([source])

    const updated = await updateReusableComponent(repository, { ...source, name: '强调列表' })

    expect(updated.id).toBe(source.id)
    await expect(updateReusableComponent(repository, { ...source, id: 'missing', name: '其他' }))
      .rejects.toThrow('不存在')
  })

  it('prevents deleting a component that is still referenced', async () => {
    const source = createDefaultReusableComponent('list', 'source-list', '圆点列表')
    const { repository } = makeRepository([source])

    await expect(deleteReusableComponent(repository, source.id, async () => true))
      .rejects.toThrow('仍被 Markdown 内容或主题布局引用')
    expect(await repository.get(source.id)).toEqual(source)
  })
})
