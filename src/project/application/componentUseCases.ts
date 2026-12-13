import type { ComponentRepository } from '../domain/componentRepository'
import {
  createDefaultReusableComponent,
  reusableComponentNameSchema,
  reusableComponentSchema,
  type ShapeComponent,
  type ReusableComponent,
  type ReusableComponentType,
} from '../domain/reusableComponent'

function getComponentTypeLabel(type: ReusableComponentType): string {
  switch (type) {
    case 'list':
      return '列表模板'
    case 'table':
      return '表格模板'
    case 'shape':
      return '形状组合'
  }
}

export function getUniqueReusableComponentName(
  components: ReusableComponent[],
  type: ReusableComponentType,
): string {
  const baseName = getComponentTypeLabel(type)
  let count = components.filter((component) => component.type === type).length + 1
  let name = `${baseName} ${count}`
  while (components.some((component) => component.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    count += 1
    name = `${baseName} ${count}`
  }
  return name
}

function assertUniqueName(
  components: ReusableComponent[],
  name: string,
  excludedId?: string,
): void {
  const normalizedName = name.toLocaleLowerCase()
  if (components.some((component) => (
    component.id !== excludedId && component.name.toLocaleLowerCase() === normalizedName
  ))) {
    throw new Error(`组件“${name}”已存在，请使用其他名称。`)
  }
}

async function persistNewComponent(
  repository: ComponentRepository,
  input: ReusableComponent,
  existing: ReusableComponent[],
): Promise<ReusableComponent> {
  const component = reusableComponentSchema.parse(input)
  assertUniqueName(existing, component.name)
  await repository.save(component)
  return component
}

export async function listReusableComponents(
  repository: ComponentRepository,
): Promise<ReusableComponent[]> {
  return repository.list()
}

export async function createReusableComponent(
  repository: ComponentRepository,
  type: ReusableComponentType,
  name: string,
  createId: () => string = () => crypto.randomUUID(),
): Promise<ReusableComponent> {
  const normalizedName = reusableComponentNameSchema.parse(name)
  return saveNewReusableComponent(
    repository,
    createDefaultReusableComponent(type, createId(), normalizedName),
  )
}

export async function saveNewReusableComponent(
  repository: ComponentRepository,
  input: ReusableComponent,
): Promise<ReusableComponent> {
  return persistNewComponent(repository, input, await repository.list())
}

export async function saveShapeComponentFromDecoration(
  repository: ComponentRepository,
  decoration: {
    color: string
    opacity: number
    layout: ShapeComponent['layout']
  },
  createId: () => string = () => crypto.randomUUID(),
): Promise<ShapeComponent> {
  const existing = await repository.list()
  const name = getUniqueReusableComponentName(existing, 'shape')
  const component = reusableComponentSchema.parse({
    ...createDefaultReusableComponent('shape', createId(), name),
    layout: decoration.layout,
    shapes: [{
      id: 'shape-1',
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      fillColor: decoration.color,
      fillOpacity: decoration.opacity,
      strokeColor: decoration.color,
      strokeOpacity: 0,
      strokeWidth: 0,
      radius: 2,
      opacity: 100,
    }],
  })
  if (component.type !== 'shape') throw new Error('无法创建形状组件。')
  const savedComponent = await persistNewComponent(repository, component, existing)
  if (savedComponent.type !== 'shape') throw new Error('保存形状组件失败。')
  return savedComponent
}

export async function updateReusableComponent(
  repository: ComponentRepository,
  input: ReusableComponent,
): Promise<ReusableComponent> {
  const component = reusableComponentSchema.parse(input)
  const [existing, components] = await Promise.all([
    repository.get(component.id),
    repository.list(),
  ])
  if (!existing) throw new Error('要更新的组件不存在。')
  assertUniqueName(components, component.name, component.id)
  await repository.save(component)
  return component
}

export async function duplicateReusableComponent(
  repository: ComponentRepository,
  id: string,
  createId: () => string = () => crypto.randomUUID(),
): Promise<ReusableComponent> {
  const source = await repository.get(id)
  if (!source) throw new Error('要复制的组件不存在。')
  const components = await repository.list()
  const baseName = `${source.name} 副本`
  let name = baseName
  let suffix = 2
  while (components.some((component) => component.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    name = `${baseName} ${suffix++}`
  }
  const duplicate = reusableComponentSchema.parse({ ...source, id: createId(), name })
  await repository.save(duplicate)
  return duplicate
}

export async function deleteReusableComponent(
  repository: ComponentRepository,
  id: string,
  isReferenced: (componentId: string) => Promise<boolean> = async () => false,
): Promise<void> {
  if (!await repository.get(id)) throw new Error('要删除的组件不存在。')
  if (await isReferenced(id)) throw new Error('此组件仍被 Markdown 内容或主题布局引用，请先移除引用后再删除。')
  await repository.delete(id)
}
