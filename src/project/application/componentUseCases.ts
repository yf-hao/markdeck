import type { ComponentRepository } from '../domain/componentRepository'
import {
  createDefaultReusableComponent,
  reusableComponentNameSchema,
  reusableComponentSchema,
  type ReusableComponent,
  type ReusableComponentType,
} from '../domain/reusableComponent'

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
  const components = await repository.list()
  assertUniqueName(components, normalizedName)
  const component = createDefaultReusableComponent(type, createId(), normalizedName)
  await repository.save(component)
  return component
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
