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

export function saveProjectShapeGraphics(
  gateway: ProjectGateway,
  shapeGraphics: string,
): Promise<void> {
  return gateway.saveShapeGraphics(shapeGraphics)
}

export function saveProjectMotionDocument(
  gateway: ProjectGateway,
  motionDocument: string,
): Promise<void> {
  return gateway.saveMotionDocument(motionDocument)
}

export function deleteProjectTheme(gateway: ProjectGateway, path: string): Promise<ProjectSnapshot> {
  return gateway.deleteTheme(path)
}

export function duplicateProjectTheme(gateway: ProjectGateway, path: string): Promise<ProjectSnapshot> {
  return gateway.duplicateTheme(path)
}

export function renameProjectTheme(gateway: ProjectGateway, path: string, newName: string): Promise<ProjectSnapshot> {
  return gateway.renameTheme(path, newName)
}
