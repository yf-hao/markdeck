import { describe, expect, it } from 'vitest'
import { createBrowserProjectGateway } from './browserProjectGateway'
import { defaultTheme, serializeTheme } from '../domain/theme'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import { serializeShapeGraphicDocument } from '../domain/shapeGraphic'
import {
  createEmptyMotionDocument,
  motionDocumentSchema,
  serializeMotionDocument,
} from '../domain/motion'

class MemoryFileHandle {
  contents: string | Blob = ''

  async getFile() {
    const contents = this.contents
    const blob = contents instanceof Blob ? contents : new Blob([contents])
    return {
      text: async () => blob.text(),
      arrayBuffer: async () => blob.arrayBuffer(),
      type: contents instanceof Blob ? contents.type : '',
      size: blob.size,
    }
  }

  async createWritable() {
    let pending: string | Blob = ''
    return {
      write: async (contents: string | Blob) => {
        pending = contents
      },
      close: async () => {
        this.contents = pending
      },
      abort: async () => {},
    }
  }
}

class MemoryDirectoryHandle {
  directories = new Map<string, MemoryDirectoryHandle>()
  files = new Map<string, MemoryFileHandle>()

  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    const directory = this.directories.get(name)
    if (directory) return directory
    if (this.files.has(name)) throw new DOMException('Entry is a file', 'TypeMismatchError')
    if (!options?.create) throw new DOMException('Entry not found', 'NotFoundError')
    const created = new MemoryDirectoryHandle()
    this.directories.set(name, created)
    return created
  }

  async getFileHandle(name: string, options?: { create?: boolean }) {
    const file = this.files.get(name)
    if (file) return file
    if (this.directories.has(name)) throw new DOMException('Entry is a directory', 'TypeMismatchError')
    if (!options?.create) throw new DOMException('Entry not found', 'NotFoundError')
    const created = new MemoryFileHandle()
    this.files.set(name, created)
    return created
  }

  async removeEntry(name: string) {
    if (!this.directories.delete(name) && !this.files.delete(name)) {
      throw new DOMException('Entry not found', 'NotFoundError')
    }
  }

  async *values() {
    for (const name of this.directories.keys()) yield { kind: 'directory' as const, name }
    for (const name of this.files.keys()) yield { kind: 'file' as const, name }
  }
}

describe('browser project gateway', () => {
  it('creates and reopens projects, saves changes, and rejects external edits', async () => {
    const parent = new MemoryDirectoryHandle()
    const creator = createBrowserProjectGateway(async () => parent)

    const created = await creator.createProject('课程演示')

    expect(created?.manifest.name).toBe('课程演示')
    expect(created?.content).toContain('# 新建演示文稿')

    const projectDirectory = parent.directories.get('课程演示')
    expect(projectDirectory).toBeDefined()
    const gateway = createBrowserProjectGateway(async () => projectDirectory ?? null)
    const opened = await gateway.openProject()
    expect(opened?.content).toBe(created?.content)
    expect(opened?.shapeGraphics).toContain('schemaVersion: 1')
    expect(opened?.motionDocument).toContain('contentPositions: {}')

    await gateway.saveDocument('# Saved in browser')
    const document = projectDirectory?.files.get('lesson.md')
    expect(document?.contents).toBe('# Saved in browser')

    await gateway.saveShapeGraphics('schemaVersion: 1\nslides: {}\n')
    expect(projectDirectory?.files.get('graphics.yaml')?.contents)
      .toBe('schemaVersion: 1\nslides: {}\n')

    const updatedTheme = projectDirectory?.directories.get('themes')?.files.get('classroom.yaml')
    if (!updatedTheme) throw new Error('theme file missing')
    const newTheme = serializeTheme({
      ...defaultTheme,
      colors: { ...defaultTheme.colors, accent: '#654321' },
    })
    await gateway.saveTheme(newTheme)
    expect(updatedTheme.contents).toBe(newTheme)
    updatedTheme.contents = `${newTheme}# external edit\n`
    await expect(gateway.saveTheme(newTheme)).rejects.toThrow('其他程序修改')

    if (document) document.contents = '# Edited externally'
    await expect(gateway.saveDocument('# Local edit')).rejects.toThrow('其他程序修改')
    expect(document?.contents).toBe('# Edited externally')
  })

  it('opens legacy projects without a graphics document as empty', async () => {
    const parent = new MemoryDirectoryHandle()
    const creator = createBrowserProjectGateway(async () => parent)
    await creator.createProject('旧项目')

    const projectDirectory = parent.directories.get('旧项目')
    if (!projectDirectory) throw new Error('project directory missing')
    await projectDirectory.removeEntry('graphics.yaml')
    await projectDirectory.removeEntry('motion.yaml')

    const reader = createBrowserProjectGateway(async () => projectDirectory)
    const reopened = await reader.openProject()
    expect(reopened?.shapeGraphics).toBe('schemaVersion: 1\nslides: {}\n')
    expect(reopened?.motionDocument).toBe(
      serializeMotionDocument(createEmptyMotionDocument()),
    )
  })

  it('does not replace a project directory with the same name', async () => {
    const parent = new MemoryDirectoryHandle()
    parent.directories.set('已有项目', new MemoryDirectoryHandle())
    const gateway = createBrowserProjectGateway(async () => parent)

    await expect(gateway.createProject('已有项目')).rejects.toThrow('已存在')
  })

  it('saves referenced project images and reloads them as data URLs', async () => {
    const parent = new MemoryDirectoryHandle()
    const gateway = createBrowserProjectGateway(async () => parent)
    await gateway.createProject('品牌封面')

    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf5sAAAAASUVORK5CYII='
    const asset = await gateway.saveAsset('logo-1.png', dataUrl)
    const theme = serializeTheme({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...defaultTheme.layouts.cover,
          elements: defaultTheme.layouts.cover.elements.map((element, index) => index === 0
            ? { ...element, backgroundImage: asset.path }
            : element),
        },
      },
    })
    await gateway.saveTheme(theme)

    const reader = createBrowserProjectGateway(async () => parent.directories.get('品牌封面') ?? null)
    const reopened = await reader.openProject()
    expect(reopened?.assets[asset.path]).toBe(dataUrl)
  })

  it('creates, persists, and activates project themes', async () => {
    const parent = new MemoryDirectoryHandle()
    const gateway = createBrowserProjectGateway(async () => parent)
    const created = await gateway.createProject('主题项目')
    expect(created?.themes).toHaveLength(1)

    const darkTheme = serializeTheme({
      ...defaultTheme,
      name: '深色课堂',
      colors: { ...defaultTheme.colors, background: '#101820', foreground: '#f5f5f5' },
    })

    const snapshot = await gateway.createTheme('深色课堂', darkTheme)
    expect(snapshot.manifest.defaultTheme).toMatch(/^themes\/深色课堂-/)
    expect(snapshot.theme).toBe(darkTheme)
    expect(snapshot.themes.map((theme) => theme.name)).toEqual(['深色课堂', 'classroom'])
    expect(snapshot.themes.find((theme) => theme.name === '深色课堂')?.content).toBe(darkTheme)

    const switchedBack = await gateway.activateTheme('themes/classroom.yaml')
    expect(switchedBack.theme).toContain('name: classroom')
    expect(switchedBack.manifest.defaultTheme).toBe('themes/classroom.yaml')
  })

  it('persists page-level shape instances and rejects external graphic-document edits', async () => {
    const parent = new MemoryDirectoryHandle()
    const gateway = createBrowserProjectGateway(async () => parent)
    await gateway.createProject('页面图形项目')
    const document = {
      schemaVersion: 1 as const,
      slides: {
        'eb77668e-8e95-47fb-a688-f5916f91a82b': {
          instances: [{
            id: '18bb43b0-c357-42d2-8c07-1df9f8c833d5',
            componentId: 'shape-library-id',
            x: 10,
            y: 20,
            width: 40,
            height: 30,
            zIndex: 0,
            textBindings: [],
          }],
        },
      },
    }
    const serialized = serializeShapeGraphicDocument(document)
    await gateway.saveShapeGraphics(serialized)

    const reader = createBrowserProjectGateway(async () => parent.directories.get('页面图形项目') ?? null)
    const reopened = await reader.openProject()
    expect(reopened?.shapeGraphics).toBe(serialized)

    const graphicsFile = parent.directories.get('页面图形项目')?.files.get('graphics.yaml')
    if (!graphicsFile) throw new Error('shape graphics file missing')
    graphicsFile.contents = 'schemaVersion: 1\nslides: {}\n'
    await expect(gateway.saveShapeGraphics(serialized)).rejects.toThrow('其他程序修改')
  })

  it('persists motion documents and rejects external motion-file edits', async () => {
    const parent = new MemoryDirectoryHandle()
    const gateway = createBrowserProjectGateway(async () => parent)
    await gateway.createProject('动效项目')
    const targetId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const serialized = serializeMotionDocument(motionDocumentSchema.parse({
    schemaVersion: 1,
    slides: {
      'slide-1': {
        steps: [{
          id: '47d855f2-d0b4-4a34-86af-1f938a2df5bf',
          effect: 'fade-in',
          targets: [{ kind: 'content-block', id: targetId }],
        }],
      },
    },
    }))

    await gateway.saveMotionDocument(serialized)
    const reader = createBrowserProjectGateway(async () => parent.directories.get('动效项目') ?? null)
    const reopened = await reader.openProject()
    expect(reopened?.motionDocument).toBe(serialized)

    const motionFile = parent.directories.get('动效项目')?.files.get('motion.yaml')
    if (!motionFile) throw new Error('motion file missing')
    motionFile.contents = serializeMotionDocument(createEmptyMotionDocument())
    await expect(gateway.saveMotionDocument(serialized)).rejects.toThrow('其他程序修改')
  })

  it('treats a missing component directory as empty and persists component changes', async () => {
    const parent = new MemoryDirectoryHandle()
    const gateway = createBrowserProjectGateway(async () => parent)
    await gateway.createProject('组件项目')
    const projectDirectory = parent.directories.get('组件项目')
    if (!projectDirectory) throw new Error('project directory missing')
    await projectDirectory.removeEntry('components')

    expect(await gateway.list()).toEqual([])
    expect(await gateway.get('bullet-list')).toBeNull()

    const component = createDefaultReusableComponent('list', 'bullet-list', '圆点列表')
    await gateway.save(component)
    expect(await gateway.get(component.id)).toEqual(component)
    expect(await gateway.list()).toEqual([component])
    expect(projectDirectory.directories.has('components')).toBe(true)

    await gateway.delete(component.id)
    expect(await gateway.list()).toEqual([])
  })
})
