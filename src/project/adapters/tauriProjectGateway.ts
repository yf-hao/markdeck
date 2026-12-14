import { invoke, isTauri } from '@tauri-apps/api/core'
import { projectAssetSchema, projectSnapshotSchema, type ProjectGateway } from '../domain/project'
import { parseShapeGraphicDocument } from '../domain/shapeGraphic'
import { parseMotionDocument } from '../domain/motion'

async function invokeProjectSnapshot(
  command: 'create_project' | 'open_project' | 'open_recent_project' | 'activate_project_theme' | 'create_project_theme' | 'delete_project_theme' | 'duplicate_project_theme' | 'rename_project_theme',
  args?: { name: string } | { path: string } | { name: string; theme: string } | { path: string; newName: string },
) {
  const result = await invoke<unknown>(command, args)
  return result === null ? null : projectSnapshotSchema.parse(result)
}

async function invokeRequiredProjectSnapshot(
  command: 'activate_project_theme' | 'create_project_theme' | 'delete_project_theme' | 'duplicate_project_theme' | 'rename_project_theme',
  args: { path: string } | { name: string; theme: string } | { path: string; newName: string },
) {
  const result = await invoke<unknown>(command, args)
  if (result === null) throw new Error(`Tauri 命令“${command}”未返回项目。`)
  return projectSnapshotSchema.parse(result)
}

export const tauriProjectGateway: ProjectGateway = {
  createProject: (name) => invokeProjectSnapshot('create_project', { name }),
  openProject: () => invokeProjectSnapshot('open_project'),
  async openRecentProject(path) {
    const snapshot = await invokeProjectSnapshot('open_recent_project', { path })
    if (!snapshot) throw new Error('无法打开最近项目。')
    return snapshot
  },
  saveDocument: (content) => invoke<void>('save_project_document', { content }),
  saveTheme: (theme) => invoke<void>('save_project_theme', { theme }),
  saveShapeGraphics: (shapeGraphics) => {
    parseShapeGraphicDocument(shapeGraphics)
    return invoke<void>('save_project_shape_graphics', { shapeGraphics })
  },
  saveMotionDocument: (motionDocument) => {
    parseMotionDocument(motionDocument)
    return invoke<void>('save_project_motion_document', { motionDocument })
  },
  activateTheme: (path) => invokeRequiredProjectSnapshot('activate_project_theme', { path }),
  createTheme: (name, theme) => invokeRequiredProjectSnapshot('create_project_theme', { name, theme }),
  deleteTheme: (path) => invokeRequiredProjectSnapshot('delete_project_theme', { path }),
  duplicateTheme: (path) => invokeRequiredProjectSnapshot('duplicate_project_theme', { path }),
  renameTheme: (path, newName) => invokeRequiredProjectSnapshot('rename_project_theme', { path, newName }),
  async saveAsset(filename, dataUrl) {
    const result = await invoke<unknown>('save_project_asset', { filename, dataUrl })
    return projectAssetSchema.parse(result)
  },
}

export function isDesktopApp(): boolean {
  return isTauri()
}
