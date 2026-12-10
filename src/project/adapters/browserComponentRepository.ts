import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import type { ComponentRepository } from '../domain/componentRepository'
import {
  reusableComponentIdSchema,
  reusableComponentSchema,
  type ReusableComponent,
} from '../domain/reusableComponent'

interface ComponentFileAccess {
  listFiles(directory: string): Promise<string[] | null>
  readText(path: string): Promise<string | null>
  writeText(path: string, contents: string): Promise<void>
  removeFile(path: string): Promise<void>
}

function getComponentPath(id: string): string {
  return `components/${reusableComponentIdSchema.parse(id)}.yaml`
}

function parseComponent(contents: string, expectedId?: string): ReusableComponent {
  const component = reusableComponentSchema.parse(parseYaml(contents))
  if (expectedId !== undefined && component.id !== expectedId) {
    throw new Error(`组件文件 ID 与文件名不匹配：“${expectedId}”。`)
  }
  return component
}

export function createBrowserComponentRepository(
  files: ComponentFileAccess,
): ComponentRepository {
  return {
    async list() {
      const filenames = await files.listFiles('components')
      if (!filenames) return []
      const components = await Promise.all(
        filenames
          .filter((filename) => filename.toLowerCase().endsWith('.yaml'))
          .map(async (filename) => {
            const id = reusableComponentIdSchema.parse(filename.slice(0, -5))
            const contents = await files.readText(getComponentPath(id))
            if (contents === null) throw new Error(`组件文件“${filename}”在读取前已消失。`)
            return parseComponent(contents, id)
          }),
      )
      return components.sort((first, second) => first.name.localeCompare(second.name, 'zh-CN'))
    },

    async get(id) {
      const safeId = reusableComponentIdSchema.parse(id)
      const contents = await files.readText(getComponentPath(safeId))
      return contents === null ? null : parseComponent(contents, safeId)
    },

    async save(input) {
      const component = reusableComponentSchema.parse(input)
      await files.writeText(getComponentPath(component.id), stringifyYaml(component))
    },

    async delete(id) {
      await files.removeFile(getComponentPath(id))
    },
  }
}
