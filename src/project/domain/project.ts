import { z } from 'zod'

const projectNamePattern = /^[^<>:"/\\|?*]+$/

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, '项目名称不能为空。')
  .max(128, '项目名称不能超过 64 个字符。')
  .refine((name) => Array.from(name).length <= 64, '项目名称不能超过 64 个字符。')
  .regex(projectNamePattern, '项目名称不能包含文件系统保留字符。')
  .refine(
    (name) => !Array.from(name).some((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint < 32 || (codePoint >= 127 && codePoint <= 159)
    }),
    '项目名称不能包含控制字符。',
  )
  .refine((name) => !name.endsWith('.'), '项目名称不能以句点结尾。')

export const projectRelativePathSchema = z
  .string()
  .min(1)
  .refine(
    (path) =>
      !path.startsWith('/') &&
      !path.includes('\\') &&
      !path.includes(':') &&
      path.split('/').every((part) => part !== '' && part !== '.' && part !== '..'),
    '项目路径必须是项目目录内的相对路径。',
  )

export const projectManifestSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().uuid(),
  name: projectNameSchema,
  mainDocument: projectRelativePathSchema.refine((path) => path.endsWith('.md')),
  defaultTheme: projectRelativePathSchema,
})

export type ProjectManifest = z.infer<typeof projectManifestSchema>

export const projectAssetSchema = z.object({
  path: projectRelativePathSchema,
  dataUrl: z.string().regex(/^data:image\/(?:png|jpeg|webp);base64,/),
})

export const projectThemeEntrySchema = z.object({
  path: projectRelativePathSchema,
  name: z.string().min(1).max(64),
  content: z.string().optional(),
})

export const projectSnapshotSchema = z.object({
  path: z.string().optional(),
  manifest: projectManifestSchema,
  content: z.string(),
  theme: z.string(),
  shapeGraphics: z.string().default('schemaVersion: 1\nslides: {}\n'),
  motionDocument: z.string().default('schemaVersion: 1\nslides: {}\ncontentPositions: {}\n'),
  assets: z.record(z.string(), z.string()).default({}),
  themes: z.array(projectThemeEntrySchema).default([]),
})

export type ProjectSnapshot = z.infer<typeof projectSnapshotSchema>
export type ProjectAsset = z.infer<typeof projectAssetSchema>
export type ProjectThemeEntry = z.infer<typeof projectThemeEntrySchema>

export interface ProjectGateway {
  createProject(name: string): Promise<ProjectSnapshot | null>
  openProject(): Promise<ProjectSnapshot | null>
  openRecentProject?(path: string): Promise<ProjectSnapshot>
  saveDocument(content: string): Promise<void>
  saveTheme(theme: string): Promise<void>
  saveShapeGraphics(shapeGraphics: string): Promise<void>
  saveMotionDocument(motionDocument: string): Promise<void>
  saveAsset(filename: string, dataUrl: string): Promise<ProjectAsset>
  activateTheme(path: string): Promise<ProjectSnapshot>
  createTheme(name: string, theme: string): Promise<ProjectSnapshot>
  deleteTheme(path: string): Promise<ProjectSnapshot>
  duplicateTheme(path: string): Promise<ProjectSnapshot>
  renameTheme(path: string, newName: string): Promise<ProjectSnapshot>
}
