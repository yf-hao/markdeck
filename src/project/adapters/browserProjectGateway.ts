import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import {
  projectManifestSchema,
  projectRelativePathSchema,
  projectSnapshotSchema,
  type ProjectGateway,
  type ProjectAsset,
  type ProjectManifest,
  type ProjectSnapshot,
  type ProjectThemeEntry,
} from '../domain/project'
import { parseTheme } from '../domain/theme'
import { parseShapeGraphicDocument } from '../domain/shapeGraphic'
import {
  createEmptyMotionDocument,
  parseMotionDocument,
  serializeMotionDocument,
} from '../domain/motion'
import { createBrowserComponentRepository } from './browserComponentRepository'
import type { ComponentRepository } from '../domain/componentRepository'

interface BrowserWritableFile {
  write(contents: string | Blob): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}

interface BrowserFileHandle {
  getFile(): Promise<{
    text(): Promise<string>
    arrayBuffer(): Promise<ArrayBuffer>
    type: string
    size: number
  }>
  createWritable(): Promise<BrowserWritableFile>
}

interface BrowserDirectoryHandle {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<BrowserDirectoryHandle>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<BrowserFileHandle>
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>
  values(): AsyncIterableIterator<{ kind: 'file' | 'directory'; name: string }>
}

interface FileSystemAccessWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<BrowserDirectoryHandle>
}

interface BrowserOpenProject {
  root: BrowserDirectoryHandle
  manifest: ProjectManifest
  savedContent: string
  savedTheme: string
  savedShapeGraphics: string
  savedMotionDocument: string
  savedManifest: string
}

const defaultDocument = '# 新建演示文稿\n\n## 第一部分\n\n在这里开始编写 Markdown 内容。\n\n## 第二部分\n\n使用二级标题创建新的演示页面。\n'
const defaultShapeGraphics = 'schemaVersion: 1\nslides: {}\n'
const defaultMotionDocument = serializeMotionDocument(createEmptyMotionDocument())

function getErrorName(error: unknown): string {
  return error instanceof DOMException ? error.name : ''
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function pickDirectory(): Promise<BrowserDirectoryHandle | null> {
  const browserWindow = window as FileSystemAccessWindow
  const picker = browserWindow.showDirectoryPicker
  if (!picker) {
    throw new Error('当前浏览器不支持目录访问。请使用最新版 Chrome 或 Edge，并通过 localhost 或 HTTPS 打开。')
  }
  try {
    return await picker.call(browserWindow, { mode: 'readwrite' })
  } catch (error) {
    if (getErrorName(error) === 'AbortError') return null
    throw new Error(`无法选择项目目录：${getErrorMessage(error)}`)
  }
}

async function getProjectFile(
  root: BrowserDirectoryHandle,
  relativePath: string,
  create = false,
): Promise<BrowserFileHandle> {
  const safePath = projectRelativePathSchema.parse(relativePath)
  const parts = safePath.split('/')
  const fileName = parts.pop()
  if (!fileName) throw new Error('项目文件路径无效。')
  let directory = root
  for (const part of parts) {
    directory = await directory.getDirectoryHandle(part)
  }
  return directory.getFileHandle(fileName, { create })
}

async function readProjectText(root: BrowserDirectoryHandle, relativePath: string): Promise<string> {
  const handle = await getProjectFile(root, relativePath)
  return (await handle.getFile()).text()
}

async function readOptionalProjectText(
  root: BrowserDirectoryHandle,
  relativePath: string,
  fallback: string,
): Promise<string> {
  try {
    return await readProjectText(root, relativePath)
  } catch (error) {
    if (getErrorName(error) === 'NotFoundError') return fallback
    throw error
  }
}

async function writeProjectText(
  root: BrowserDirectoryHandle,
  relativePath: string,
  contents: string,
): Promise<void> {
  const handle = await getProjectFile(root, relativePath, true)
  const writable = await handle.createWritable()
  try {
    await writable.write(contents)
    await writable.close()
  } catch (error) {
    try {
      await writable.abort()
    } catch (abortError) {
      throw new AggregateError(
        [error, abortError],
        `写入“${relativePath}”失败，且无法取消未完成的写入。`,
      )
    }
    throw new Error(`写入“${relativePath}”失败：${getErrorMessage(error)}`)
  }
}

function getAssetMimeType(filename: string): string {
  const extension = filename.split('.').pop()?.toLowerCase()
  if (extension === 'png') return 'image/png'
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  if (extension === 'webp') return 'image/webp'
  throw new Error('仅支持 PNG、JPEG 或 WebP 图片。')
}

function dataUrlToBlob(dataUrl: string, expectedMimeType: string): Blob {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!match || match[1] !== expectedMimeType) throw new Error('图片数据格式无效。')
  const binary = atob(match[2] ?? '')
  if (binary.length > 10 * 1024 * 1024) throw new Error('图片大小不能超过 10 MB。')
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  if (!isValidImageBytes(bytes, expectedMimeType)) {
    throw new Error('图片内容与文件扩展名不匹配，或图片数据无效。')
  }
  return new Blob([bytes], { type: expectedMimeType })
}

function isValidImageBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      .every((byte, index) => bytes[index] === byte)
  }
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  return mimeType === 'image/webp'
    && bytes.length >= 12
    && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF'
    && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP'
}

async function loadProjectAssets(
  root: BrowserDirectoryHandle,
  themeText: string,
): Promise<Record<string, string>> {
  const theme = parseTheme(themeText)
  const paths = Object.values(theme.layouts)
    .flatMap((layout) => layout.elements.flatMap((element) => (
      element.type === 'shape' && element.backgroundImage ? [element.backgroundImage] : []
    )))
  const assets: Record<string, string> = {}
  for (const path of new Set(paths)) {
    const handle = await getProjectFile(root, path)
    const file = await handle.getFile()
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      throw new Error(`项目图片“${path}”不是受支持的 PNG、JPEG 或 WebP 文件。`)
    }
    if (file.size > 10 * 1024 * 1024) throw new Error(`项目图片“${path}”超过 10 MB。`)
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!isValidImageBytes(bytes, file.type)) {
      throw new Error(`项目图片“${path}”内容与格式不匹配，或图片数据无效。`)
    }
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    assets[path] = `data:${file.type};base64,${btoa(binary)}`
  }
  return assets
}

async function loadProjectThemes(root: BrowserDirectoryHandle): Promise<ProjectThemeEntry[]> {
  const directory = await root.getDirectoryHandle('themes')
  const themes: ProjectThemeEntry[] = []
  for await (const entry of directory.values()) {
    if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith('.yaml')) continue
    const path = `themes/${entry.name}`
    const content = await readProjectText(root, path)
    const theme = parseTheme(content)
    themes.push({ path, name: theme.name, content })
  }
  return themes.sort((first, second) => first.name.localeCompare(second.name, 'zh-CN'))
}

async function loadProject(root: BrowserDirectoryHandle): Promise<BrowserOpenProject & { snapshot: ProjectSnapshot }> {
  const manifestText = await readProjectText(root, 'project.yaml')
  const manifest = projectManifestSchema.parse(parseYaml(manifestText))
  const content = await readProjectText(root, manifest.mainDocument)
  const theme = await readProjectText(root, manifest.defaultTheme)
  const shapeGraphics = await readOptionalProjectText(root, 'graphics.yaml', defaultShapeGraphics)
  parseShapeGraphicDocument(shapeGraphics)
  const motionDocument = await readOptionalProjectText(root, 'motion.yaml', defaultMotionDocument)
  parseMotionDocument(motionDocument)
  const assets = await loadProjectAssets(root, theme)
  const themes = await loadProjectThemes(root)
  const snapshot = projectSnapshotSchema.parse({
    manifest,
    content,
    theme,
    shapeGraphics,
    motionDocument,
    assets,
    themes,
  })
  return {
    root,
    manifest,
    savedContent: content,
    savedTheme: theme,
    savedShapeGraphics: shapeGraphics,
    savedMotionDocument: motionDocument,
    savedManifest: manifestText,
    snapshot,
  }
}

async function assertProjectNameAvailable(parent: BrowserDirectoryHandle, name: string): Promise<void> {
  for (const getHandle of [
    () => parent.getDirectoryHandle(name),
    () => parent.getFileHandle(name),
  ]) {
    let exists = false
    try {
      await getHandle()
      exists = true
    } catch (error) {
      const errorName = getErrorName(error)
      if (errorName !== 'NotFoundError' && errorName !== 'TypeMismatchError') {
        throw new Error(`无法检查项目名称“${name}”：${getErrorMessage(error)}`)
      }
    }
    if (exists) throw new Error(`“${name}”已存在，请使用其他项目名称。`)
  }
}

async function createProjectFiles(root: BrowserDirectoryHandle, name: string): Promise<void> {
  const manifest: ProjectManifest = {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    name,
    mainDocument: 'lesson.md',
    defaultTheme: 'themes/classroom.yaml',
  }

  await root.getDirectoryHandle('themes', { create: true })
  await root.getDirectoryHandle('layouts', { create: true })
  await root.getDirectoryHandle('assets', { create: true })
  await root.getDirectoryHandle('components', { create: true })
  await root.getDirectoryHandle('exports', { create: true })
  await writeProjectText(root, 'project.yaml', stringifyYaml(manifest))
  await writeProjectText(root, 'lesson.md', defaultDocument)
  await writeProjectText(root, 'graphics.yaml', defaultShapeGraphics)
  await writeProjectText(root, 'motion.yaml', defaultMotionDocument)
  await writeProjectText(root, 'themes/classroom.yaml', `schemaVersion: 1
name: classroom
colors:
  background: "#ffffff"
  foreground: "#1a2437"
  accent: "#2563c9"
  surface: "#f4f7fb"
  muted: "#667085"
  border: "#ccd4df"
  codeBackground: "#f3f5f8"
typography:
  headingFont: 'Inter, "Noto Sans SC", system-ui, sans-serif'
  bodyFont: 'Inter, "Noto Sans SC", system-ui, sans-serif'
`)
  await writeProjectText(root, 'layouts/cover.yaml', 'schemaVersion: 1\nname: cover\n')
  await writeProjectText(root, 'layouts/content.yaml', 'schemaVersion: 1\nname: content\n')
}

export function isBrowserProjectAccessAvailable(): boolean {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && typeof (window as FileSystemAccessWindow).showDirectoryPicker === 'function'
}

export function createBrowserProjectGateway(
  chooseDirectory: typeof pickDirectory = pickDirectory,
): ProjectGateway & ComponentRepository {
  let currentProject: BrowserOpenProject | null = null
  const componentRepository = createBrowserComponentRepository({
    async listFiles(directoryName) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      let directory: BrowserDirectoryHandle
      try {
        directory = await currentProject.root.getDirectoryHandle(directoryName)
      } catch (error) {
        if (getErrorName(error) === 'NotFoundError') return null
        throw new Error(`无法读取“${directoryName}”目录：${getErrorMessage(error)}`)
      }
      const filenames: string[] = []
      for await (const entry of directory.values()) {
        if (entry.kind === 'file') filenames.push(entry.name)
      }
      return filenames
    },
    async readText(relativePath) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      try {
        return await readProjectText(currentProject.root, relativePath)
      } catch (error) {
        if (getErrorName(error) === 'NotFoundError') return null
        throw new Error(`无法读取“${relativePath}”：${getErrorMessage(error)}`)
      }
    },
    async writeText(relativePath, contents) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const directoryName = relativePath.split('/')[0]
      if (!directoryName) throw new Error('组件文件路径无效。')
      await currentProject.root.getDirectoryHandle(directoryName, { create: true })
      await writeProjectText(currentProject.root, relativePath, contents)
    },
    async removeFile(relativePath) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const [directoryName, filename, ...extra] = relativePath.split('/')
      if (!directoryName || !filename || extra.length > 0) throw new Error('组件文件路径无效。')
      const directory = await currentProject.root.getDirectoryHandle(directoryName)
      await directory.removeEntry(filename)
    },
  })

  return {
    ...componentRepository,
    async createProject(name) {
      const parent = await chooseDirectory()
      if (!parent) return null
      await assertProjectNameAvailable(parent, name)

      let projectDirectory: BrowserDirectoryHandle | null = null
      try {
        projectDirectory = await parent.getDirectoryHandle(name, { create: true })
        await createProjectFiles(projectDirectory, name)
        const loaded = await loadProject(projectDirectory)
        currentProject = loaded
        return loaded.snapshot
      } catch (error) {
        if (projectDirectory) {
          try {
            await parent.removeEntry(name, { recursive: true })
          } catch (cleanupError) {
            throw new AggregateError(
              [error, cleanupError],
              `创建项目失败，且无法清理“${name}”目录。`,
            )
          }
        }
        throw new Error(`创建项目失败：${getErrorMessage(error)}`)
      }
    },

    async openProject() {
      const root = await chooseDirectory()
      if (!root) return null
      try {
        const loaded = await loadProject(root)
        currentProject = loaded
        return loaded.snapshot
      } catch (error) {
        throw new Error(`无法打开项目：${getErrorMessage(error)}`)
      }
    },

    async saveDocument(content) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const path = currentProject.manifest.mainDocument
      const currentContent = await readProjectText(currentProject.root, path)
      if (currentContent !== currentProject.savedContent) {
        throw new Error('Markdown 文档已被其他程序修改。请先重新打开项目，再继续编辑。')
      }

      const handle = await getProjectFile(currentProject.root, path)
      const writable = await handle.createWritable()
      try {
        const latestContent = await readProjectText(currentProject.root, path)
        if (latestContent !== currentProject.savedContent) {
          throw new Error('Markdown 文档已被其他程序修改。请先重新打开项目，再继续编辑。')
        }
        await writable.write(content)
        await writable.close()
      } catch (error) {
        try {
          await writable.abort()
        } catch (abortError) {
          throw new AggregateError(
            [error, abortError],
            '保存失败，且无法取消未完成的写入。',
          )
        }
        throw error
      }
      currentProject.savedContent = content
    },

    async saveTheme(theme) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const path = currentProject.manifest.defaultTheme
      const parsedTheme = parseTheme(theme)
      await loadProjectAssets(currentProject.root, theme)
      const duplicateName = (await loadProjectThemes(currentProject.root))
        .some((entry) => entry.path !== path && entry.name === parsedTheme.name)
      if (duplicateName) throw new Error('已有同名主题，请使用其他名称。')
      const currentTheme = await readProjectText(currentProject.root, path)
      if (currentTheme !== currentProject.savedTheme) {
        throw new Error('主题文件已被其他程序修改。请先重新打开项目，再继续编辑。')
      }

      const handle = await getProjectFile(currentProject.root, path)
      const writable = await handle.createWritable()
      try {
        const latestTheme = await readProjectText(currentProject.root, path)
        if (latestTheme !== currentProject.savedTheme) {
          throw new Error('主题文件已被其他程序修改。请先重新打开项目，再继续编辑。')
        }
        await writable.write(theme)
        await writable.close()
      } catch (error) {
        try {
          await writable.abort()
        } catch (abortError) {
          throw new AggregateError([error, abortError], '保存主题失败，且无法取消未完成的写入。')
        }
        throw error
      }
      currentProject.savedTheme = theme
    },

    async saveShapeGraphics(shapeGraphics) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      parseShapeGraphicDocument(shapeGraphics)
      const currentGraphics = await readOptionalProjectText(
        currentProject.root,
        'graphics.yaml',
        defaultShapeGraphics,
      )
      if (currentGraphics !== currentProject.savedShapeGraphics) {
        throw new Error('页面图形文件已被其他程序修改。请先重新打开项目，再继续编辑。')
      }
      const latestGraphics = await readOptionalProjectText(
        currentProject.root,
        'graphics.yaml',
        defaultShapeGraphics,
      )
      if (latestGraphics !== currentProject.savedShapeGraphics) {
        throw new Error('页面图形文件已被其他程序修改。请先重新打开项目，再继续编辑。')
      }
      await writeProjectText(currentProject.root, 'graphics.yaml', shapeGraphics)
      currentProject.savedShapeGraphics = shapeGraphics
    },

    async saveMotionDocument(motionDocument) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      parseMotionDocument(motionDocument)
      const currentMotionDocument = await readOptionalProjectText(
        currentProject.root,
        'motion.yaml',
        defaultMotionDocument,
      )
      if (currentMotionDocument !== currentProject.savedMotionDocument) {
        throw new Error('动效文件已被其他程序修改。请先重新打开项目，再继续编辑。')
      }
      const latestMotionDocument = await readOptionalProjectText(
        currentProject.root,
        'motion.yaml',
        defaultMotionDocument,
      )
      if (latestMotionDocument !== currentProject.savedMotionDocument) {
        throw new Error('动效文件已被其他程序修改。请先重新打开项目，再继续编辑。')
      }
      await writeProjectText(currentProject.root, 'motion.yaml', motionDocument)
      currentProject.savedMotionDocument = motionDocument
    },

    async activateTheme(path) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const safePath = projectRelativePathSchema.parse(path)
      if (!safePath.startsWith('themes/') || !safePath.toLowerCase().endsWith('.yaml')) {
        throw new Error('主题路径无效。')
      }
      const manifestOnDisk = await readProjectText(currentProject.root, 'project.yaml')
      if (manifestOnDisk !== currentProject.savedManifest) {
        throw new Error('项目清单已被其他程序修改。请先重新打开项目，再继续编辑。')
      }
      const themeText = await readProjectText(currentProject.root, safePath)
      parseTheme(themeText)
      await loadProjectAssets(currentProject.root, themeText)
      const nextManifest = { ...currentProject.manifest, defaultTheme: safePath }
      await writeProjectText(currentProject.root, 'project.yaml', stringifyYaml(nextManifest))
      const loaded = await loadProject(currentProject.root)
      currentProject = loaded
      return loaded.snapshot
    },

    async createTheme(name, themeText) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const normalizedName = name.trim()
      if (!normalizedName || normalizedName.length > 64) {
        throw new Error('主题名称不能为空且不能超过 64 个字符。')
      }
      const parsedTheme = parseTheme(themeText)
      if (parsedTheme.name !== normalizedName) {
        throw new Error('主题名称与主题配置不一致。')
      }
      await loadProjectAssets(currentProject.root, themeText)
      const existingThemes = await loadProjectThemes(currentProject.root)
      if (existingThemes.some((theme) => theme.name === normalizedName)) {
        throw new Error('已有同名主题，请使用其他名称。')
      }
      const filename = `${normalizedName.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'theme'}-${crypto.randomUUID().slice(0, 8)}.yaml`
      const path = `themes/${filename}`
      await writeProjectText(currentProject.root, path, themeText)
      try {
        const manifestOnDisk = await readProjectText(currentProject.root, 'project.yaml')
        if (manifestOnDisk !== currentProject.savedManifest) {
          throw new Error('项目清单已被其他程序修改。请先重新打开项目，再继续编辑。')
        }
        await writeProjectText(
          currentProject.root,
          'project.yaml',
          stringifyYaml({ ...currentProject.manifest, defaultTheme: path }),
        )
        const loaded = await loadProject(currentProject.root)
        currentProject = loaded
        return loaded.snapshot
      } catch (error) {
        const directory = await currentProject.root.getDirectoryHandle('themes')
        try {
          await directory.removeEntry(filename)
        } catch (cleanupError) {
          throw new AggregateError([error, cleanupError], '创建主题失败，且无法清理新主题文件。')
        }
        throw error
      }
    },

    async saveAsset(filename, dataUrl): Promise<ProjectAsset> {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      if (!/^[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(filename)) {
        throw new Error('图片文件名无效。')
      }
      const mimeType = getAssetMimeType(filename)
      const blob = dataUrlToBlob(dataUrl, mimeType)
      const assetsDirectory = await currentProject.root.getDirectoryHandle('assets', { create: true })
      const handle = await assetsDirectory.getFileHandle(filename, { create: true })
      const writable = await handle.createWritable()
      try {
        await writable.write(blob)
        await writable.close()
      } catch (error) {
        try {
          await writable.abort()
        } catch (abortError) {
          throw new AggregateError([error, abortError], '保存图片失败，且无法取消未完成的写入。')
        }
        throw new Error(`保存图片失败：${getErrorMessage(error)}`)
      }
      return { path: `assets/${filename}`, dataUrl }
    },

    async deleteTheme(path) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const safePath = projectRelativePathSchema.parse(path)
      if (!safePath.startsWith('themes/') || !safePath.toLowerCase().endsWith('.yaml')) {
        throw new Error('主题路径无效。')
      }
      if (safePath === currentProject.manifest.defaultTheme) {
        throw new Error('不能删除当前激活的主题。请先切换到其他主题。')
      }
      const filename = safePath.split('/').pop()
      if (!filename) throw new Error('主题文件名无效。')
      const themesDirectory = await currentProject.root.getDirectoryHandle('themes')
      try {
        await themesDirectory.removeEntry(filename)
      } catch (error) {
        throw new Error(`无法删除主题文件：${getErrorMessage(error)}`)
      }
      const loaded = await loadProject(currentProject.root)
      currentProject = loaded
      return loaded.snapshot
    },

    async duplicateTheme(path) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const safePath = projectRelativePathSchema.parse(path)
      if (!safePath.startsWith('themes/') || !safePath.toLowerCase().endsWith('.yaml')) {
        throw new Error('主题路径无效。')
      }
      const sourceThemeText = await readProjectText(currentProject.root, safePath)
      const parsedTheme = parseTheme(sourceThemeText)
      const baseNameMatch = safePath.match(/themes\/(.+?)(?:-[\da-f]{8})?\.yaml$/i)
      const baseName = baseNameMatch ? baseNameMatch[1] : 'theme-copy'
      const newName = `${baseName}-copy`
      const existingThemes = await loadProjectThemes(currentProject.root)
      let finalName = newName
      let counter = 1
      while (existingThemes.some((theme) => theme.name === finalName) || finalName === parsedTheme.name) {
        finalName = `${newName}-${counter}`
        counter++
      }
      const copiedTheme = { ...parsedTheme, name: finalName }
      const themeText = stringifyYaml(copiedTheme)
      const filename = `${finalName.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'theme'}-${crypto.randomUUID().slice(0, 8)}.yaml`
      const newPath = `themes/${filename}`
      await writeProjectText(currentProject.root, newPath, themeText)
      const loaded = await loadProject(currentProject.root)
      currentProject = loaded
      return loaded.snapshot
    },

    async renameTheme(path, newName) {
      if (!currentProject) throw new Error('当前没有打开的项目。')
      const safePath = projectRelativePathSchema.parse(path)
      if (!safePath.startsWith('themes/') || !safePath.toLowerCase().endsWith('.yaml')) {
        throw new Error('主题路径无效。')
      }
      const normalizedName = newName.trim()
      if (!normalizedName || normalizedName.length > 64) {
        throw new Error('主题名称不能为空且不能超过 64 个字符。')
      }
      const themeText = await readProjectText(currentProject.root, safePath)
      const parsedTheme = parseTheme(themeText)
      if (parsedTheme.name === normalizedName) {
        throw new Error('新名称与当前名称相同。')
      }
      const existingThemes = await loadProjectThemes(currentProject.root)
      if (existingThemes.some((theme) => theme.path !== safePath && theme.name === normalizedName)) {
        throw new Error('已有同名主题，请使用其他名称。')
      }
      const renamedTheme = { ...parsedTheme, name: normalizedName }
      const newThemeText = stringifyYaml(renamedTheme)
      const handle = await getProjectFile(currentProject.root, safePath)
      const writable = await handle.createWritable()
      try {
        const latestTheme = await readProjectText(currentProject.root, safePath)
        if (latestTheme !== themeText) {
          throw new Error('主题文件已被其他程序修改。请先重新打开项目，再继续编辑。')
        }
        await writable.write(newThemeText)
        await writable.close()
      } catch (error) {
        try {
          await writable.abort()
        } catch (abortError) {
          throw new AggregateError([error, abortError], '重命名主题失败，且无法取消未完成的写入。')
        }
        throw error
      }
      const loaded = await loadProject(currentProject.root)
      currentProject = loaded
      return loaded.snapshot
    },
  }
}

export const browserProjectGateway = createBrowserProjectGateway()
