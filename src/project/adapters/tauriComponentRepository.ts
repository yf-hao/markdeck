import { invoke } from '@tauri-apps/api/core'
import type { ComponentRepository } from '../domain/componentRepository'
import { reusableComponentSchema, type ReusableComponent } from '../domain/reusableComponent'

export const tauriComponentRepository: ComponentRepository = {
  async list() {
    const components = await invoke<unknown[]>('list_project_components')
    return components
      .map((component) => reusableComponentSchema.parse(component))
      .sort((first, second) => first.name.localeCompare(second.name, 'zh-CN'))
  },

  async get(id) {
    const component = await invoke<unknown | null>('get_project_component', { id })
    return component === null ? null : reusableComponentSchema.parse(component)
  },

  async save(component: ReusableComponent) {
    const validated = reusableComponentSchema.parse(component)
    await invoke<void>('save_project_component', { component: validated })
  },

  async delete(id) {
    await invoke<void>('delete_project_component', { id })
  },
}
