import { projectNameSchema, type ProjectGateway, type ProjectSnapshot } from '../domain/project'

export async function createProject(
  gateway: ProjectGateway,
  name: string,
): Promise<ProjectSnapshot | null> {
  const validatedName = projectNameSchema.parse(name)
  return gateway.createProject(validatedName)
}

export function openProject(gateway: ProjectGateway): Promise<ProjectSnapshot | null> {
  return gateway.openProject()
}

export function saveProjectDocument(gateway: ProjectGateway, content: string): Promise<void> {
  return gateway.saveDocument(content)
}

export function saveProjectTheme(gateway: ProjectGateway, theme: string): Promise<void> {
  return gateway.saveTheme(theme)
}
