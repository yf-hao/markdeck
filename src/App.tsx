import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
} from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window'
import { AppTitleBar } from './project/ui/AppTitleBar'
import { markdown } from '@codemirror/lang-markdown'
import { EditorView, scrollPastEnd } from '@codemirror/view'
import {
  ArrowDownToLine,
  Boxes,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FilePlus,
  FileText,
  Folder,
  LayoutGrid,
  LayoutList,
  Maximize,
  Moon,
  Palette,
  Play,
  Plus,
  Save,
  Shapes,
  Square,
  Sun,
} from 'lucide-react'
import type { ContentBlock, Presentation, Slide } from './core/model'
import { createMarkdownPageBreakInsertion } from './markdown/pageBreak'
import {
  shouldApplyShapeComponentInline,
  wrapInComponentDirective,
  wrapInInlineShapeDirective,
} from './markdown/componentMarkup'
import { parsePresentation } from './markdown/parsePresentation'
import { formatHeadingNumber } from './markdown/headingNumbering'
import {
  updateContentBlockSelection,
  updateMotionTargetSelection,
} from './renderer/contentBlockSelection'
import {
  createContentBlockDuplicateInsertion,
  createPlainTextContentReplacement,
  duplicateContentBlockSource,
  getPlainTextContentEdit,
} from './markdown/contentEditing'
import {
  insertContentAnchor,
  isContentAnchorId,
  removeContentAnchor,
  replaceContentSourceRange,
} from './markdown/contentBlocks'
import { insertSlideAnchor, hasSlideAnchorNear } from './markdown/slideAnchors'
import {
  createProject,
  openProject,
  saveProjectDocument,
  saveProjectMotionDocument,
  saveProjectShapeGraphics,
  saveProjectTheme,
} from './project/application/projectUseCases'
import {
  removeContentBlockReferences,
  removeMotionStep as removeMotionStepFromDocument,
  updateMotionStepEffect,
  updateMotionStepTrigger,
} from './project/application/motionUseCases'
import { browserProjectGateway, isBrowserProjectAccessAvailable } from './project/adapters/browserProjectGateway'
import { readBrowserMotionDraft, saveBrowserMotionDraft } from './project/adapters/browserMotionDraft'
import { isDesktopApp, tauriProjectGateway } from './project/adapters/tauriProjectGateway'
import { tauriComponentRepository } from './project/adapters/tauriComponentRepository'
import {
  createReusableComponent,
  deleteReusableComponent,
  duplicateReusableComponent,
  getUniqueReusableComponentName,
  listReusableComponents,
  saveShapeComponentFromDecoration,
  updateReusableComponent,
} from './project/application/componentUseCases'
import type { ComponentRepository } from './project/domain/componentRepository'
import type { ProjectSnapshot } from './project/domain/project'
import {
  type ReusableComponent,
  type ReusableComponentType,
} from './project/domain/reusableComponent'
import { defaultTheme, parseTheme, serializeTheme, type PresentationTheme } from './project/domain/theme'
import {
  createEmptyMotionDocument,
  hasContentBlockMotionTarget,
  motionDocumentSchema,
  parseMotionDocument,
  serializeMotionDocument,
  motionStepSchema,
  motionEffectIds,
  motionTriggerValues,
  type ContentBlockPosition,
  type MotionDecoration,
  type MotionDocument,
  type MotionEffectId,
  type MotionTrigger,
} from './project/domain/motion'
import {
  buildMotionPlaybackGroups,
  findNextMotionPlaybackGroup,
  getAutomaticMotionPlaybackGroups,
} from './project/domain/motionTimeline'
import {
  createEmptyShapeGraphicDocument,
  getShapeGraphicIssues,
  isShapeComponentReferenced,
  parseShapeGraphicDocument,
  serializeShapeGraphicDocument,
  type ShapeGraphicDocument,
  type ShapeGraphicInstance,
} from './project/domain/shapeGraphic'
import {
  createShapeGraphicInstance,
  removeShapeGraphicInstance,
  updateShapeGraphicInstance,
} from './project/application/shapeGraphicUseCases'
import { ComponentWorkbench } from './project/ui/ComponentWorkbench'
import { ProjectHome, type RecentProject } from './project/ui/ProjectHome'
import { ThemeColorPicker } from './project/ui/ThemeColorPicker'
import { ThemedSelect } from './project/ui/ThemedSelect'
import { ThemeEditor } from './project/ui/ThemeEditor'
import { SlideView } from './renderer/SlideView'
import { PageTransitionStage } from './renderer/PageTransitionStage'
import { SlideThumbnail } from './renderer/SlideThumbnail'
import {
  prepareSlideMotionPlayback,
  validateMotionTargets,
  type SlideMotionPlayback,
} from './renderer/motion/slideMotionPlayback'
import defaultMarkdown from '../examples/lesson.md?raw'
import './App.css'
import './renderer/slideContent.css'

type Activity = 'project' | 'content' | 'theme' | 'components'
type Appearance = 'light' | 'dark'
type ContentMode = 'basic' | 'motion'

const motionEffectLabels: Record<MotionEffectId, string> = {
  'fade-in': '淡入',
  'rise-in': '上移进入',
  'slide-in': '滑入',
  emphasis: '强调',
}
const motionTriggerLabels: Record<MotionTrigger, string> = {
  auto: '自动',
  sync: '同步',
  click: '点击',
}
const motionTriggerOptions = motionTriggerValues.map((value) => ({
  value,
  label: motionTriggerLabels[value],
}))
const noMotionTargets: ReadonlySet<string> = new Set()
const noContentBlockPositions: Readonly<Record<string, ContentBlockPosition>> = {}

const defaultPageBreakLayoutValue = '__markdeck_default_layout__'
const pageBreakLayoutValuePrefix = 'layout:'

interface ContentEditDraft {
  range: ContentBlock['sourceRange']
  expectedText: string
  prefix: string
  value: string
  suffix: string
}

interface PlaybackPosition {
  slideId: string | null
  stepIndex: number
  restoreSteps: boolean
}

const noMotionSteps: MotionDocument['slides'][string]['steps'] = []
const noMotionDecorations: Record<string, MotionDecoration> = {}
const recentProjectsStorageKey = 'markdeck.recent-projects'

function readRecentProjects(): RecentProject[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(recentProjectsStorageKey) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is RecentProject => (
      typeof item === 'object'
      && item !== null
      && typeof item.path === 'string'
      && typeof item.name === 'string'
      && typeof item.lastOpenedAt === 'number'
      && Number.isFinite(item.lastOpenedAt)
    )).slice(0, 20)
  } catch {
    return []
  }
}

function readInitialDraft(): {
  markdown: string
  motionDocument: MotionDocument
  error: string
} {
  let markdown = defaultMarkdown
  try {
    markdown = localStorage.getItem('markdeck.lesson') ?? defaultMarkdown
  } catch (error) {
    return {
      markdown,
      motionDocument: createEmptyMotionDocument(),
      error: error instanceof Error ? `无法读取浏览器草稿：${error.message}` : '无法读取浏览器草稿。',
    }
  }
  try {
    return {
      markdown,
      motionDocument: readBrowserMotionDraft(localStorage),
      error: '',
    }
  } catch (error) {
    return {
      markdown,
      motionDocument: createEmptyMotionDocument(),
      error: error instanceof Error
        ? `无法读取浏览器动效草稿：${error.message}`
        : '无法读取浏览器动效草稿。',
    }
  }
}

function ensureContentBlockAnchors(
  source: string,
  blocks: readonly ContentBlock[],
): { source: string; ids: string[] } {
  let anchoredSource = source
  const ids = blocks
    .slice()
    .sort((left, right) => right.sourceRange.start - left.sourceRange.start)
    .map((block) => {
      if (isContentAnchorId(block.id)) return block.id
      const id = crypto.randomUUID()
      anchoredSource = insertContentAnchor(
        anchoredSource,
        block.sourceRange,
        source.slice(block.sourceRange.start, block.sourceRange.end),
        id,
        block.kind,
      )
      return id
    })
  return { source: anchoredSource, ids }
}

function getReusableComponentTypeLabel(type: ReusableComponentType): string {
  switch (type) {
    case 'list':
      return '列表'
    case 'table':
      return '表格'
    case 'shape':
      return '形状组合'
  }
}

function findSlideIndexAtSourcePosition(
  slides: readonly Slide[],
  position: number,
): number | undefined {
  const matchingIndex = slides.findIndex((slide) => (
    slide.sourceRange
    && position >= slide.sourceRange.start
    && position < slide.sourceRange.end
  ))
  if (matchingIndex >= 0) return matchingIndex
  const lastIndex = slides.length - 1
  const lastSlide = slides[lastIndex]
  if (lastSlide?.sourceRange && position === lastSlide.sourceRange.end) return lastIndex
  return undefined
}

function App() {
  const [isDesktop] = useState(isDesktopApp)
  const [hasBrowserProjectAccess] = useState(isBrowserProjectAccessAvailable)
  const canManageProjects = isDesktop || hasBrowserProjectAccess
  const projectGateway = isDesktop ? tauriProjectGateway : browserProjectGateway
  const componentRepository: ComponentRepository = isDesktop ? tauriComponentRepository : browserProjectGateway
  const [initialDraft] = useState(readInitialDraft)
  const [usingBrowserExample, setUsingBrowserExample] = useState(false)
  const [project, setProject] = useState<ProjectSnapshot | null>(null)
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(() => isDesktop ? readRecentProjects() : [])
  const [components, setComponents] = useState<ReusableComponent[]>([])
  const [componentDrafts, setComponentDrafts] = useState<Record<string, ReusableComponent>>({})
  const [savedMarkdown, setSavedMarkdown] = useState(initialDraft.markdown)
  const [markdownText, setMarkdownText] = useState(isDesktop ? '' : initialDraft.markdown)
  const [shapeGraphics, setShapeGraphics] = useState<ShapeGraphicDocument>(createEmptyShapeGraphicDocument)
  const [savedShapeGraphics, setSavedShapeGraphics] = useState<ShapeGraphicDocument>(createEmptyShapeGraphicDocument)
  const [selectedShapeGraphicInstanceId, setSelectedShapeGraphicInstanceId] = useState<string | null>(null)
  const [shapeComponentToPlaceId, setShapeComponentToPlaceId] = useState('')
  const [theme, setTheme] = useState<PresentationTheme>(defaultTheme)
  const [savedTheme, setSavedTheme] = useState<PresentationTheme>(defaultTheme)
  const [presentation, setPresentation] = useState<Presentation | null>(null)
  const [componentIssues, setComponentIssues] = useState<string[]>([])
  const [contentIssues, setContentIssues] = useState<string[]>([])
  const [activeSlideIndex, setActiveSlideIndex] = useState(0)
  const [selectedContentBlockId, setSelectedContentBlockId] = useState<string | null>(null)
  const [contentBlockSelection, setContentBlockSelection] = useState<{
    slideId: string | null
    ids: Set<string>
  }>({ slideId: null, ids: new Set() })
  const [motionSelection, setMotionSelection] = useState<{
    slideId: string | null
    ids: Set<string>
  }>({ slideId: null, ids: new Set() })
  const [contentMode, setContentMode] = useState<ContentMode>('basic')
  const [isContentModeMenuOpen, setIsContentModeMenuOpen] = useState(false)
  const [motionDocument, setMotionDocument] = useState<MotionDocument>(initialDraft.motionDocument)
  const [savedMotionDocument, setSavedMotionDocument] = useState<MotionDocument>(createEmptyMotionDocument)
  const [motionEffect, setMotionEffect] = useState<MotionEffectId>('fade-in')
  const [motionStepSelection, setMotionStepSelection] = useState<{
    slideId: string
    stepId: string
  } | null>(null)
  const [contentEditDraft, setContentEditDraft] = useState<ContentEditDraft | null>(null)
  const [slideViewMode, setSlideViewMode] = useState<'list' | 'thumbnails'>('list')
  const [activity, setActivity] = useState<Activity>('content')
  const [appearance, setAppearance] = useState<Appearance>('light')
  const [diagnostic, setDiagnostic] = useState(isDesktop ? '' : initialDraft.error)
  const [storageDiagnostic, setStorageDiagnostic] = useState('')
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackPosition, setPlaybackPosition] = useState<PlaybackPosition>({
    slideId: null,
    stepIndex: -1,
    restoreSteps: false,
  })
  const [isExporting, setIsExporting] = useState(false)
  const [isProjectBusy, setIsProjectBusy] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [showProjectHome, setShowProjectHome] = useState(false)
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false)
  const [pendingProjectAction, setPendingProjectAction] = useState<(() => Promise<void>) | null>(null)
  const editorViewRef = useRef<EditorView | null>(null)
  const copiedContentBlockSourceRef = useRef<string | null>(null)
  const editorToolsRef = useRef<HTMLDivElement | null>(null)
  const contentModeMenuRef = useRef<HTMLDivElement | null>(null)
  const contentModeButtonRef = useRef<HTMLButtonElement | null>(null)
  const presentationStageRef = useRef<HTMLElement | null>(null)
  const motionPlaybackRef = useRef<{
    slideId: string
    playback: SlideMotionPlayback | null
    error?: string
  } | null>(null)
  const playbackTransitionRef = useRef(false)
  const playbackEpochRef = useRef(0)
  const playbackPositionRef = useRef(playbackPosition)
  const motionDraftSerializedRef = useRef(JSON.stringify(initialDraft.motionDocument))
  const updatePlaybackPosition = useCallback((position: PlaybackPosition) => {
    playbackPositionRef.current = position
    setPlaybackPosition(position)
  }, [])
  const [pageBreakLayout, setPageBreakLayout] = useState('')
  const [activeEditorTool, setActiveEditorTool] = useState<'content' | 'pagination' | null>(null)
  const [isShapeMenuOpen, setIsShapeMenuOpen] = useState(false)
  const [editingDecoration, setEditingDecoration] = useState<{
    slideId: string
    blockId: string
  } | null>(null)
  const [isSavingShapeComponent, setIsSavingShapeComponent] = useState(false)
  const previewComponents = useMemo(
    () => components.map((component) => componentDrafts[component.id] ?? component),
    [componentDrafts, components],
  )
  const shapeGraphicIssues = useMemo(
    () => getShapeGraphicIssues(shapeGraphics, previewComponents),
    [previewComponents, shapeGraphics],
  )
  const isThemeDirty = JSON.stringify(theme) !== JSON.stringify(savedTheme)
  const hasComponentDrafts = Object.keys(componentDrafts).length > 0
  const isShapeGraphicsDirty = JSON.stringify(shapeGraphics) !== JSON.stringify(savedShapeGraphics)
  const isMotionDirty = JSON.stringify(motionDocument) !== JSON.stringify(savedMotionDocument)
  const isDirty = project !== null && (
    markdownText !== savedMarkdown
    || isThemeDirty
    || isShapeGraphicsDirty
    || isMotionDirty
    || hasComponentDrafts
  )

  useEffect(() => {
    if (!isContentModeMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !contentModeMenuRef.current?.contains(event.target)) {
        setIsContentModeMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsContentModeMenuOpen(false)
        contentModeButtonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isContentModeMenuOpen])

  useEffect(() => {
    if (!activeEditorTool && !isShapeMenuOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      const isContentComponentOption = target instanceof Element
        && target.closest('.editor-content-component-select')
      if (
        target instanceof Node
        && !editorToolsRef.current?.contains(target)
        && !isContentComponentOption
      ) {
        setActiveEditorTool(null)
        setIsShapeMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveEditorTool(null)
        setIsShapeMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [activeEditorTool, isShapeMenuOpen])

  useEffect(() => {
    if (!isDesktop) return
    const window = getCurrentWindow()
    if (project) {
      void window.setSize(new LogicalSize(1440, 900)).then(() => window.center())
      return
    }
    const card = document.querySelector<HTMLElement>('.project-home-welcome')
    if (!card) return

    let scheduled = false
    const resizeToCard = () => {
      if (scheduled) return
      scheduled = true
      requestAnimationFrame(() => {
        scheduled = false
        const { width, height } = card.getBoundingClientRect()
        void window.setSize(new LogicalSize(Math.ceil(width), Math.ceil(height)))
          .then(() => window.center())
          .catch((error: unknown) => console.error('无法将启动窗口调整为欢迎卡片尺寸。', error))
      })
    }

    const observer = new ResizeObserver(resizeToCard)
    observer.observe(card)
    resizeToCard()
    return () => observer.disconnect()
  }, [isDesktop, project])

  useEffect(() => {
    let active = true
    void parsePresentation(markdownText, previewComponents)
      .then((result) => {
        if (!active) return
        setPresentation(result)
        setComponentIssues(result.componentIssues ?? [])
        setContentIssues(result.contentIssues ?? [])
        setActiveSlideIndex((index) => Math.max(0, Math.min(index, result.slides.length - 1)))
        setDiagnostic('')
      })
      .catch((error: unknown) => {
        if (!active) return
        setComponentIssues([])
        setContentIssues([])
        setDiagnostic(error instanceof Error ? error.message : 'Markdown 解析失败。')
      })
    return () => {
      active = false
    }
  }, [markdownText, previewComponents])

  const saveDraft = (value: string) => {
    setMarkdownText(value)
    if (project) return
    try {
      localStorage.setItem('markdeck.lesson', value)
      setSavedMarkdown(value)
      setStorageDiagnostic('')
    } catch (error) {
      setStorageDiagnostic(
        error instanceof Error
          ? `无法保存浏览器草稿：${error.message}`
          : '无法保存浏览器草稿。',
      )
    }
  }

  useEffect(() => {
    if (project) return
    const serializedState = JSON.stringify(motionDocument)
    if (serializedState === motionDraftSerializedRef.current) return
    try {
      saveBrowserMotionDraft(localStorage, motionDocument)
      motionDraftSerializedRef.current = serializedState
      setStorageDiagnostic('')
    } catch (error) {
      setStorageDiagnostic(
        error instanceof Error
          ? `无法保存浏览器动效草稿：${error.message}`
          : '无法保存浏览器动效草稿。',
      )
    }
  }, [motionDocument, project])

  const uploadThemeAsset = async (file: File) => {
    if (!project) throw new Error('请先打开或创建项目，再上传主题图片。')
    if (file.size > 10 * 1024 * 1024) throw new Error('图片大小不能超过 10 MB。')
    const extensionByMimeType: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
    }
    const extension = extensionByMimeType[file.type]
    if (!extension) throw new Error('仅支持 PNG、JPEG 或 WebP 图片。')
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result)
        else reject(new Error('无法读取所选图片。'))
      }
      reader.onerror = () => reject(new Error('无法读取所选图片。'))
      reader.readAsDataURL(file)
    })
    const asset = await projectGateway.saveAsset(`media-${crypto.randomUUID()}.${extension}`, dataUrl)
    setProject((current) => current
      ? { ...current, assets: { ...current.assets, [asset.path]: asset.dataUrl } }
      : current)
    return asset
  }

  const installProjectSnapshot = async (snapshot: ProjectSnapshot) => {
    const loadedTheme = parseTheme(snapshot.theme)
    const loadedShapeGraphics = parseShapeGraphicDocument(snapshot.shapeGraphics)
    const loadedMotionDocument = parseMotionDocument(snapshot.motionDocument)
    const loadedComponents = await listReusableComponents(componentRepository)
    setProject(snapshot)
    setMarkdownText(snapshot.content)
    setSavedMarkdown(snapshot.content)
    setTheme(loadedTheme)
    setSavedTheme(loadedTheme)
    setComponents(loadedComponents)
    setComponentDrafts({})
    setShapeGraphics(loadedShapeGraphics)
    setSavedShapeGraphics(loadedShapeGraphics)
    setMotionDocument(loadedMotionDocument)
    setSavedMotionDocument(loadedMotionDocument)
    setSelectedShapeGraphicInstanceId(null)
    setMotionSelection({ slideId: null, ids: new Set() })
  }

  const selectProjectTheme = async (path: string) => {
    if (isDirty) throw new Error('请先保存当前更改，再切换主题。')
    const snapshot = await projectGateway.activateTheme(path)
    await installProjectSnapshot(snapshot)
  }

  const createProjectTheme = async (name: string) => {
    if (isDirty) throw new Error('请先保存当前更改，再新建主题。')
    const nextTheme = { ...theme, name }
    const snapshot = await projectGateway.createTheme(name, serializeTheme(nextTheme))
    await installProjectSnapshot(snapshot)
  }

  const duplicateProjectTheme = async (path: string) => {
    if (isDirty) throw new Error('请先保存当前更改，再复制主题。')
    const snapshot = await projectGateway.duplicateTheme(path)
    await installProjectSnapshot(snapshot)
  }

  const deleteProjectTheme = async (path: string) => {
    if (isDirty) throw new Error('请先保存当前更改，再删除主题。')
    const snapshot = await projectGateway.deleteTheme(path)
    await installProjectSnapshot(snapshot)
  }

  const renameProjectTheme = async (path: string, newName: string) => {
    if (isDirty) throw new Error('请先保存当前更改，再重命名主题。')
    const snapshot = await projectGateway.renameTheme(path, newName)
    await installProjectSnapshot(snapshot)
  }

  const saveCurrentProject = useCallback(async () => {
    if (!project || !isDirty) return true
    const componentDraftsToSave = Object.values(componentDrafts)
    setIsSaving(true)
    setDiagnostic('')
    try {
      if (markdownText !== savedMarkdown) {
        await saveProjectDocument(projectGateway, markdownText)
        setSavedMarkdown(markdownText)
      }
      if (isThemeDirty) {
        const serializedTheme = serializeTheme(theme)
        await saveProjectTheme(projectGateway, serializedTheme)
        const savedThemeValue = parseTheme(serializedTheme)
        setTheme(savedThemeValue)
        setSavedTheme(savedThemeValue)
        setProject((current) => current
          ? {
            ...current,
            theme: serializedTheme,
            themes: current.themes.map((entry) => entry.path === current.manifest.defaultTheme
              ? { ...entry, name: savedThemeValue.name, content: serializedTheme }
              : entry),
          }
          : current)
      }
      if (isShapeGraphicsDirty) {
        const serializedShapeGraphics = serializeShapeGraphicDocument(shapeGraphics)
        await saveProjectShapeGraphics(projectGateway, serializedShapeGraphics)
        const savedShapeGraphicsValue = parseShapeGraphicDocument(serializedShapeGraphics)
        setShapeGraphics(savedShapeGraphicsValue)
        setSavedShapeGraphics(savedShapeGraphicsValue)
        setProject((current) => current
          ? { ...current, shapeGraphics: serializedShapeGraphics }
          : current)
      }
      if (isMotionDirty) {
        const serializedMotionDocument = serializeMotionDocument(motionDocument)
        await saveProjectMotionDocument(projectGateway, serializedMotionDocument)
        const savedMotionDocumentValue = parseMotionDocument(serializedMotionDocument)
        setMotionDocument(savedMotionDocumentValue)
        setSavedMotionDocument(savedMotionDocumentValue)
        setProject((current) => current
          ? { ...current, motionDocument: serializedMotionDocument }
          : current)
      }
      if (componentDraftsToSave.length > 0) {
        for (const component of componentDraftsToSave) {
          const currentComponent = components.find((item) => item.id === component.id)
          if (currentComponent?.type === 'shape') {
            const invalidTextBindings = Object.values(shapeGraphics.slides)
              .flatMap((slide) => slide.instances)
              .filter((instance) => instance.componentId === component.id)
              .flatMap((instance) => instance.textBindings)
              .filter((binding) => component.type !== 'shape' || !component.shapes.some((shape) => (
                shape.type === 'rectangle' && shape.id === binding.shapeId
              )))
            if (invalidTextBindings.length > 0) {
              throw new Error('此形状组合仍有页面文字绑定。请先解除这些绑定，再删除或改为线段形状。')
            }
          }
          await updateReusableComponent(componentRepository, component)
        }
        setComponents(await listReusableComponents(componentRepository))
        setComponentDrafts((current) => {
          const next = { ...current }
          for (const component of componentDraftsToSave) {
            if (JSON.stringify(next[component.id]) === JSON.stringify(component)) {
              delete next[component.id]
            }
          }
          return next
        })
      }
      return true
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法保存项目文档。')
      return false
    } finally {
      setIsSaving(false)
    }
  }, [
    componentDrafts,
    componentRepository,
    components,
    isDirty,
    isMotionDirty,
    motionDocument,
    isShapeGraphicsDirty,
    isThemeDirty,
    markdownText,
    project,
    projectGateway,
    savedMarkdown,
    shapeGraphics,
    theme,
  ])

  const runProjectAction = async (action: () => Promise<void>) => {
    setIsProjectBusy(true)
    setDiagnostic('')
    try {
      await action()
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '项目操作失败。')
    } finally {
      setIsProjectBusy(false)
    }
  }

  const requestProjectAction = (action: () => Promise<void>) => {
    setShowProjectHome(false)
    if (isDirty) {
      setPendingProjectAction(() => action)
      setShowUnsavedDialog(true)
      return
    }
    void runProjectAction(action)
  }

  const createAndInstallProject = async (name: string) => {
    const snapshot = await createProject(projectGateway, name)
    if (!snapshot) return
    await installProjectSnapshot(snapshot)
    rememberRecentProject(snapshot)
    setActivity('content')
    setShowProjectHome(false)
  }

  const rememberRecentProject = (snapshot: ProjectSnapshot) => {
    if (!snapshot.path) return
    const next = [
      { path: snapshot.path, name: snapshot.manifest.name, lastOpenedAt: Date.now() },
      ...recentProjects.filter((item) => item.path !== snapshot.path),
    ].slice(0, 20)
    setRecentProjects(next)
    try {
      localStorage.setItem(recentProjectsStorageKey, JSON.stringify(next))
    } catch {
      // Recent projects remain available for this session if storage is unavailable.
    }
  }

  const removeRecentProject = (path: string) => {
    const next = recentProjects.filter((item) => item.path !== path)
    setRecentProjects(next)
    try {
      localStorage.setItem(recentProjectsStorageKey, JSON.stringify(next))
    } catch {
      // Keep the visible list updated even if storage is unavailable.
    }
  }

  const performCreateProject = (name: string) => {
    void runProjectAction(() => createAndInstallProject(name))
  }

  const performOpenProject = () => {
    requestProjectAction(async () => {
      const snapshot = await openProject(projectGateway)
      if (!snapshot) return
      await installProjectSnapshot(snapshot)
      rememberRecentProject(snapshot)
      setActivity('content')
      setShowProjectHome(false)
    })
  }

  const performOpenRecentProject = (path: string) => {
    requestProjectAction(async () => {
      const snapshot = await projectGateway.openRecentProject?.(path)
      if (!snapshot) throw new Error('当前项目存储不支持从最近项目打开。')
      await installProjectSnapshot(snapshot)
      rememberRecentProject(snapshot)
      setActivity('content')
      setShowProjectHome(false)
    })
  }

  const createComponent = async (type: ReusableComponentType): Promise<ReusableComponent> => {
    const existing = await listReusableComponents(componentRepository)
    const name = getUniqueReusableComponentName(existing, type)
    const component = await createReusableComponent(componentRepository, type, name)
    setComponents(await listReusableComponents(componentRepository))
    return component
  }

  const updateComponent = async (component: ReusableComponent): Promise<void> => {
    const currentComponent = components.find((item) => item.id === component.id)
    if (currentComponent?.type === 'shape') {
      const invalidTextBindings = Object.values(shapeGraphics.slides)
        .flatMap((slide) => slide.instances)
        .filter((instance) => instance.componentId === component.id)
        .flatMap((instance) => instance.textBindings)
        .filter((binding) => component.type !== 'shape' || !component.shapes.some((shape) => (
          shape.type === 'rectangle' && shape.id === binding.shapeId
        )))
      if (invalidTextBindings.length > 0) {
        throw new Error('此形状组合仍有页面文字绑定。请先解除这些绑定，再删除或改为线段形状。')
      }
    }
    const updated = await updateReusableComponent(componentRepository, component)
    setComponents((current) => current.map((item) => item.id === updated.id ? updated : item))
    setComponentDrafts((current) => {
      if (JSON.stringify(current[updated.id]) !== JSON.stringify(updated)) return current
      const next = { ...current }
      delete next[updated.id]
      return next
    })
  }

  const updateComponentDraft = (component: ReusableComponent): void => {
    const savedComponent = components.find((item) => item.id === component.id)
    setComponentDrafts((current) => {
      const next = { ...current }
      if (savedComponent && JSON.stringify(savedComponent) === JSON.stringify(component)) {
        delete next[component.id]
      } else {
        next[component.id] = component
      }
      return next
    })
  }

  const duplicateComponent = async (id: string): Promise<ReusableComponent> => {
    const component = await duplicateReusableComponent(componentRepository, id)
    setComponents(await listReusableComponents(componentRepository))
    return component
  }

  const removeComponent = async (id: string): Promise<void> => {
    const referencePattern = new RegExp(`:::component\\{[^}]*\\bid\\s*=\\s*(?:"${id}"|'${id}')[^}]*\\}`)
    const themeReferencesComponent = (source: string): boolean => (
      Object.values(parseTheme(source).layouts).some((layout) => layout.elements.some(
        (element) => element.type === 'shape'
          && (element.componentIds.includes(id) || element.decorationComponentIds.includes(id)),
      ))
    )
    await deleteReusableComponent(
      componentRepository,
      id,
      async () => referencePattern.test(markdownText)
        || isShapeComponentReferenced(shapeGraphics, id)
        || themeReferencesComponent(serializeTheme(theme))
        || (project?.themes ?? []).some((entry) => (
          entry.content ? themeReferencesComponent(entry.content) : false
        )),
    )
    const remaining = await listReusableComponents(componentRepository)
    setComponents(remaining)
    setComponentDrafts((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
  }

  const applyComponentToSelection = (componentId: string) => {
    const editor = editorViewRef.current
    const component = previewComponents.find((item) => item.id === componentId)
    if (!editor) {
      setDiagnostic('Markdown 编辑器尚未就绪。')
      return
    }
    if (!component) {
      setDiagnostic('所选组件不存在，请刷新组件列表后重试。')
      return
    }
    const selection = editor.state.selection.main
    const selectedContentSource = editor.state.doc.sliceString(selection.from, selection.to)
    const selectedContent = selectedContentSource.trim()
    if (selection.empty || !selectedContent) {
      setDiagnostic('请先在 Markdown 编辑器中选中要应用组件的内容。')
      return
    }

    const firstLine = editor.state.doc.lineAt(selection.from)
    const lastLine = editor.state.doc.lineAt(selection.to)
    const isInlineShapeSelection = shouldApplyShapeComponentInline(
      component,
      selectedContentSource,
      firstLine.number === lastLine.number,
    )
    const replacement = isInlineShapeSelection
      ? wrapInInlineShapeDirective(component, selectedContentSource)
      : wrapInComponentDirective(component, selectedContent)
    const updatedMarkdown = [
      editor.state.doc.sliceString(0, selection.from),
      replacement,
      editor.state.doc.sliceString(selection.to),
    ].join('')

    editor.dispatch({
      changes: {
        from: selection.from,
        to: selection.to,
        insert: replacement,
      },
      selection: { anchor: selection.from + replacement.length },
    })
    saveDraft(updatedMarkdown)
    editor.focus()
    setDiagnostic('')
  }

  const clearContentSelection = () => {
    setSelectedContentBlockId(null)
    setContentBlockSelection({ slideId: activeSlide?.id ?? null, ids: new Set() })
    setMotionSelection({ slideId: activeSlide?.id ?? null, ids: new Set() })
    setMotionStepSelection(null)
  }

  const insertPageBreak = () => {
    const editor = editorViewRef.current
    if (!editor) {
      setDiagnostic('Markdown 编辑器尚未就绪。')
      return
    }

    const selectedLayout = theme.layouts[pageBreakLayout]
    const insertion = createMarkdownPageBreakInsertion(
      editor.state.doc.toString(),
      editor.state.selection.main.to,
      selectedLayout?.pageType === 'content' ? pageBreakLayout : undefined,
    )
    editor.dispatch({
      changes: {
        from: insertion.from,
        to: insertion.from,
        insert: insertion.insert,
      },
      selection: { anchor: insertion.cursor },
    })
    editor.focus()
    setDiagnostic('')
  }

  const confirmUnsavedSave = async () => {
    if (!(await saveCurrentProject())) return
    const action = pendingProjectAction
    setPendingProjectAction(null)
    setShowUnsavedDialog(false)
    if (action) void runProjectAction(action)
  }

  const confirmUnsavedDiscard = () => {
    const action = pendingProjectAction
    setPendingProjectAction(null)
    setShowUnsavedDialog(false)
    if (action) void runProjectAction(action)
  }

  useEffect(() => {
    if (!canManageProjects) return
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (isDirty) void saveCurrentProject()
      }
    }
    document.addEventListener('keydown', handleSaveShortcut)
    return () => document.removeEventListener('keydown', handleSaveShortcut)
  }, [canManageProjects, isDirty, saveCurrentProject])

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) setIsPlaying(false)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const activeSlide = presentation?.slides[activeSlideIndex]
  const pageTransition = theme.pageTransition ?? defaultTheme.pageTransition
  const activeShapeGraphicInstances = activeSlide
    ? shapeGraphics.slides[activeSlide.id]?.instances ?? []
    : []
  const selectedShapeGraphicInstance = activeShapeGraphicInstances.find(
    (instance) => instance.id === selectedShapeGraphicInstanceId,
  )
  const selectedShapeGraphicComponent = selectedShapeGraphicInstance
    ? previewComponents.find((component) => component.id === selectedShapeGraphicInstance.componentId)
    : undefined

  const addShapeComponentToActiveSlide = (componentId: string) => {
    const slide = activeSlide
    if (!project) {
      setDiagnostic('请先打开或创建项目，再向页面添加形状组合。')
      return
    }
    if (!slide?.sourceRange) {
      setDiagnostic('封面和目录页暂不支持添加页面级形状组合，请选择正文页或章节页。')
      return
    }
    const component = previewComponents.find((item) => item.id === componentId)
    if (component?.type !== 'shape') {
      setDiagnostic('请选择有效的形状组合。')
      return
    }
    const editor = editorViewRef.current
    if (!editor) {
      setDiagnostic('Markdown 编辑器尚未就绪。')
      return
    }

    try {
      const slideId = hasSlideAnchorNear(markdownText, slide.sourceRange.start, slide.id)
        ? slide.id
        : crypto.randomUUID()
      const anchoredMarkdown = insertSlideAnchor(markdownText, slide.sourceRange.start, slideId)
      if (anchoredMarkdown !== markdownText) {
        const insertedLength = anchoredMarkdown.length - markdownText.length
        editor.dispatch({
          changes: {
            from: slide.sourceRange.start,
            to: slide.sourceRange.start,
            insert: anchoredMarkdown.slice(
              slide.sourceRange.start,
              slide.sourceRange.start + insertedLength,
            ),
          },
        })
        saveDraft(anchoredMarkdown)
      }
      const nextDocument = createShapeGraphicInstance(shapeGraphics, slideId, component)
      const newInstance = nextDocument.slides[slideId]?.instances.at(-1)
      setShapeGraphics(nextDocument)
      setSelectedShapeGraphicInstanceId(newInstance?.id ?? null)
      setShapeComponentToPlaceId('')
      setIsShapeMenuOpen(false)
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法添加形状组合。')
    }
  }

  const updateActiveShapeGraphicInstance = (updated: ShapeGraphicInstance) => {
    if (!activeSlide) return
    try {
      setShapeGraphics(updateShapeGraphicInstance(
        shapeGraphics,
        activeSlide.id,
        updated,
        previewComponents,
      ))
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法更新页面形状组合。')
    }
  }

  const updateShapeGraphicText = (
    instance: ShapeGraphicInstance,
    shapeId: string,
    text: string,
  ) => {
    const textBindings = instance.textBindings.filter((binding) => (
      binding.shapeId !== shapeId
    ))
    if (text) textBindings.push({ shapeId, text })
    updateActiveShapeGraphicInstance({ ...instance, textBindings })
  }

  const deleteActiveShapeGraphicInstance = () => {
    if (!activeSlide || !selectedShapeGraphicInstance) return
    try {
      setShapeGraphics(removeShapeGraphicInstance(
        shapeGraphics,
        activeSlide.id,
        selectedShapeGraphicInstance.id,
      ))
      setSelectedShapeGraphicInstanceId(null)
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法删除页面形状组合。')
    }
  }

  const detachActiveShapeGraphicInstance = async () => {
    const instance = selectedShapeGraphicInstance
    if (!activeSlide || !instance) return
    const source = previewComponents.find((component) => component.id === instance.componentId)
    if (source?.type !== 'shape') {
      setDiagnostic('无法复制：原形状组件不存在。')
      return
    }
    try {
      const duplicate = await duplicateReusableComponent(componentRepository, source.id)
      const detached = { ...source, id: duplicate.id, name: duplicate.name }
      if (JSON.stringify(detached) !== JSON.stringify(duplicate)) {
        await updateReusableComponent(componentRepository, detached)
      }
      const refreshedComponents = await listReusableComponents(componentRepository)
      setComponents(refreshedComponents)
      setShapeGraphics(updateShapeGraphicInstance(
        shapeGraphics,
        activeSlide.id,
        { ...instance, componentId: detached.id },
        refreshedComponents,
      ))
      setDiagnostic('已复制组件并解除当前页面实例的共享引用。')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法复制形状组件。')
    }
  }

  const selectedMotionTargetIds = motionSelection.slideId === activeSlide?.id
    ? motionSelection.ids
    : noMotionTargets
  const activeMotionSteps = useMemo(
    () => activeSlide
      ? motionDocument.slides[activeSlide.id]?.steps ?? noMotionSteps
      : noMotionSteps,
    [activeSlide, motionDocument],
  )
  const activeMotionGroups = useMemo(
    () => buildMotionPlaybackGroups(activeMotionSteps),
    [activeMotionSteps],
  )
  const activeSelectedMotionStep = activeSlide
    && motionStepSelection
    && motionStepSelection.slideId === activeSlide.id
    ? activeMotionSteps.find((step) => step.id === motionStepSelection.stepId)
    : undefined
  const playbackStepIndex = playbackPosition.slideId === activeSlide?.id
    ? playbackPosition.stepIndex
    : -1
  const selectedMotionBlocks = activeSlide?.contentBlocks?.filter(
    (block) => selectedMotionTargetIds.has(block.id),
  ) ?? []
  const activeMotionDecorations = activeSlide
    ? motionDocument.slides[activeSlide.id]?.decorations ?? noMotionDecorations
    : noMotionDecorations
  const activeContentBlockPositions = activeSlide
    ? motionDocument.contentPositions[activeSlide.id] ?? noContentBlockPositions
    : noContentBlockPositions
  const activeDecorationEditor = editingDecoration && editingDecoration.slideId === activeSlide?.id
    ? activeMotionDecorations[editingDecoration.blockId]
    : undefined
  const selectedBackgroundBlocks = contentMode === 'motion'
    ? selectedMotionBlocks
    : activeSlide?.contentBlocks?.filter((block) => block.id === selectedContentBlockId) ?? []
  const selectedBlocksHaveBackground = selectedBackgroundBlocks.some(
    (block) => activeMotionDecorations[block.id] !== undefined,
  )

  const outlineBySlide = useMemo(() => {
    const labels = new Map<string, string>()
    for (const entry of presentation?.outline ?? []) {
      if (!labels.has(entry.slideId)) {
        labels.set(
          entry.slideId,
          entry.number ? `${formatHeadingNumber(entry.number)}${entry.title}` : entry.title,
        )
      }
    }
    return labels
  }, [presentation])
  const getSlideLabel = (slide: Slide) => (
    slide.type === 'cover'
      ? '封面'
      : slide.type === 'toc'
        ? '目录'
        : outlineBySlide.get(slide.id) ?? slide.navigationTitle ?? slide.title
  )

  const navigateToIndex = useCallback((
    index: number,
    stepIndex = -1,
    restoreSteps = false,
  ) => {
    const slide = presentation?.slides[index]
    if (!slide) return
    setActiveSlideIndex(index)
    setEditingDecoration(null)
    updatePlaybackPosition({ slideId: slide.id, stepIndex, restoreSteps })
  }, [presentation, updatePlaybackPosition])

  const navigateTo = (slideId: string) => {
    const index = presentation?.slides.findIndex((slide) => slide.id === slideId) ?? -1
    if (index >= 0) navigateToIndex(index)
  }

  const selectContentBlock = (
    block: NonNullable<Slide['contentBlocks']>[number],
    additive = false,
  ) => {
    const editor = editorViewRef.current
    if (!editor) {
      setDiagnostic('Markdown 编辑器尚未就绪，无法定位源码。')
      return
    }
    if (block.sourceRange.end > editor.state.doc.length) {
      setDiagnostic('内容源码范围已失效，请重新解析文档后再定位。')
      return
    }
    setEditingDecoration(null)
    const sameSlide = contentBlockSelection.slideId === activeSlide?.id
    const currentIds = sameSlide ? contentBlockSelection.ids : new Set<string>()
    const nextIds = updateContentBlockSelection(currentIds, block.id, additive)
    const currentPrimaryId = sameSlide ? selectedContentBlockId : null
    const nextPrimaryId = nextIds.has(block.id)
      ? block.id
      : currentPrimaryId && nextIds.has(currentPrimaryId)
        ? currentPrimaryId
        : nextIds.values().next().value ?? null
    setContentBlockSelection({ slideId: activeSlide?.id ?? null, ids: nextIds })
    setSelectedContentBlockId(nextPrimaryId)
    const selectedBlock = activeSlide?.contentBlocks?.find(({ id }) => id === nextPrimaryId)
    const editorSelectionBlock = selectedBlock ?? block
    editor.dispatch({
      selection: {
        anchor: editorSelectionBlock.sourceRange.start,
        head: selectedBlock ? selectedBlock.sourceRange.end : editorSelectionBlock.sourceRange.start,
      },
      effects: EditorView.scrollIntoView(editorSelectionBlock.sourceRange.start, { y: 'center' }),
    })
    editor.focus()
    setDiagnostic('')
  }

  const deleteSelectedContentBlocks = (editor: EditorView): boolean => {
    const slide = activeSlide
    if (contentMode !== 'basic' || !slide) return false
    const selectionIds = contentBlockSelection.slideId === slide.id
      ? new Set(contentBlockSelection.ids)
      : new Set<string>()
    if (selectionIds.size === 0 && selectedContentBlockId) {
      selectionIds.add(selectedContentBlockId)
    }
    const editorSelection = editor.state.selection.main
    const blocks = (slide.contentBlocks ?? []).filter((block) => (
      selectionIds.has(block.id)
      || (!editorSelection.empty
        && editorSelection.from <= block.sourceRange.start
        && editorSelection.to >= block.sourceRange.end)
    ))
    if (blocks.length === 0) return false

    const source = editor.state.doc.toString()
    const validBlocks = blocks.filter((block) => (
      block.sourceRange.end <= source.length
      && block.sourceRange.start < block.sourceRange.end
      && source.slice(block.sourceRange.start, block.sourceRange.end).length > 0
    ))
    if (validBlocks.length !== blocks.length) {
      setDiagnostic('所选内容源码范围已失效，请重新选择后再删除。')
      return true
    }

    const deletedIds = new Set(validBlocks.map((block) => block.id))
    editor.dispatch({
      changes: validBlocks
        .map((block) => {
          let from = block.sourceRange.start
          const markerId = block.sourceAnchor
          if (markerId) {
            const marker = `<!-- markdeck:element id="${markerId}" -->`
            const markerStart = source.lastIndexOf(marker, from)
            if (markerStart >= 0) {
              const markerEnd = markerStart + marker.length
              const betweenMarkerAndBlock = source.slice(markerEnd, from)
              if (/^[\t \r\n]*$/.test(betweenMarkerAndBlock)) {
                from = source.lastIndexOf('\n', markerStart - 1) + 1
              }
            }
          }

          if (from === block.sourceRange.start) {
            const blockLineStart = source.lastIndexOf('\n', from - 1) + 1
            if (blockLineStart > 0) {
              const markerLineEnd = blockLineStart - 1
              const markerLineStart = source.lastIndexOf('\n', markerLineEnd - 1) + 1
              const markerLine = source.slice(markerLineStart, markerLineEnd).replace(/\r$/, '')
              if (/^[\t ]*(?:>[\t ]*)*<!--[\t ]*markdeck:element\s+id="[0-9a-f-]+"\s*-->[\t ]*$/.test(markerLine)) {
                from = markerLineStart
              }
            }
          }
          return { from, to: block.sourceRange.end, insert: '' }
        })
        .sort((left, right) => left.from - right.from),
    })
    let updatedSource = editor.state.doc.toString()
    for (const block of validBlocks) {
      const anchorId = block.sourceAnchor ?? block.id
      if (!isContentAnchorId(anchorId)) continue
      try {
        updatedSource = removeContentAnchor(updatedSource, anchorId)
      } catch {
        // The anchor may already be included in the deleted source range.
      }
    }
    if (updatedSource !== editor.state.doc.toString()) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: updatedSource },
      })
    }
    saveDraft(updatedSource)
    setMotionDocument((current) => removeContentBlockReferences(current, deletedIds))
    setSelectedContentBlockId(null)
    setContentBlockSelection({ slideId: slide.id, ids: new Set() })
    setMotionSelection({ slideId: slide.id, ids: new Set() })
    setMotionStepSelection(null)
    setEditingDecoration(null)
    setDiagnostic('')
    return true
  }

  useEffect(() => {
    const handleSelectedBlockDelete = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (contentEditDraft) return
      const editor = editorViewRef.current
      const target = event.target
      if (
        !editor
        || !editor.hasFocus
        || (target instanceof Node && !editor.dom.contains(target))
      ) return

      if (deleteSelectedContentBlocks(editor)) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }

    document.addEventListener('keydown', handleSelectedBlockDelete, true)
    return () => document.removeEventListener('keydown', handleSelectedBlockDelete, true)
  }, [
    activeSlide,
    contentBlockSelection,
    contentEditDraft,
    contentMode,
    selectedContentBlockId,
  ])

  const selectContentMode = (mode: ContentMode) => {
    setContentMode(mode)
    setEditingDecoration(null)
    setIsContentModeMenuOpen(false)
    setActiveEditorTool(null)
    setIsShapeMenuOpen(false)
    if (mode === 'basic') {
      setMotionSelection({ slideId: activeSlide?.id ?? null, ids: new Set() })
    }
  }

  const selectMotionTarget = (block: ContentBlock, additive = false) => {
    setEditingDecoration(null)
    setMotionSelection((current) => updateMotionTargetSelection(
      current,
      activeSlide?.id ?? null,
      block.id,
      additive,
    ))
    setDiagnostic('')
  }

  const selectMotionStep = (stepId: string) => {
    const slide = activeSlide
    const step = activeMotionSteps.find((item) => item.id === stepId)
    if (!slide || !step) return

    setMotionStepSelection({ slideId: slide.id, stepId })
    setMotionSelection({
      slideId: slide.id,
      ids: new Set(step.targets
        .filter((target) => target.kind === 'content-block')
        .map((target) => target.id)),
    })
    setEditingDecoration(null)
    setDiagnostic('')
  }

  const addMotionStep = () => {
    const slide = activeSlide
    const editor = editorViewRef.current
    if (!slide || !editor || selectedMotionBlocks.length === 0) {
      setDiagnostic('请先在当前幻灯片中选择一个或多个内容块。')
      return
    }

    try {
      const source = editor.state.doc.toString()
      const { source: anchoredSource, ids } = ensureContentBlockAnchors(source, selectedMotionBlocks)
      const targets = ids.map((id) => ({ kind: 'content-block' as const, id }))
      const currentSlide = motionDocument.slides[slide.id]
      const currentSteps = currentSlide?.steps ?? []
      const step = motionStepSchema.parse({
        id: crypto.randomUUID(),
        targets,
        effect: motionEffect,
        trigger: currentSteps.length === 0 ? 'auto' : 'click',
      })
      const nextDocument = motionDocumentSchema.parse({
        ...motionDocument,
        slides: {
          ...motionDocument.slides,
          [slide.id]: {
            steps: [...(currentSlide?.steps ?? []), step],
            decorations: currentSlide?.decorations ?? noMotionDecorations,
          },
        },
      })

      if (anchoredSource !== source) {
        editor.dispatch({
          changes: { from: 0, to: editor.state.doc.length, insert: anchoredSource },
        })
      }
      setMotionDocument(nextDocument)
      setMotionSelection({ slideId: slide.id, ids: new Set(targets.map((target) => target.id)) })
      setMotionStepSelection({ slideId: slide.id, stepId: step.id })
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法创建动效步骤。')
    }
  }

  const addRectangleBackground = () => {
    const slide = activeSlide
    const editor = editorViewRef.current
    if (!slide || !editor || selectedBackgroundBlocks.length === 0) {
      setDiagnostic('请先在预览中选择一个或多个内容块。')
      return
    }

    try {
      const source = editor.state.doc.toString()
      const { source: anchoredSource, ids } = ensureContentBlockAnchors(source, selectedBackgroundBlocks)
      const currentSlide = motionDocument.slides[slide.id]
      const decorations = { ...(currentSlide?.decorations ?? {}) }
      for (const id of ids) {
        decorations[id] = {
          type: 'rectangle-background',
          colorToken: 'accent',
          opacity: 16,
          offsetX: 0,
          offsetY: 0,
          widthPercent: 100,
          minHeightPercent: 0,
          paddingEm: 0.5,
        }
      }
      const nextDocument = motionDocumentSchema.parse({
        ...motionDocument,
        slides: {
          ...motionDocument.slides,
          [slide.id]: {
            steps: currentSlide?.steps ?? [],
            decorations,
          },
        },
      })

      if (anchoredSource !== source) {
        editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: anchoredSource } })
      }
      setMotionDocument(nextDocument)
      setEditingDecoration(null)
      if (contentMode === 'basic') {
        setSelectedContentBlockId(ids[0] ?? null)
        setContentBlockSelection({ slideId: slide.id, ids: new Set(ids) })
      } else setMotionSelection({ slideId: slide.id, ids: new Set(ids) })
      setIsShapeMenuOpen(false)
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法为所选内容添加矩形背景。')
    }
  }

  const removeRectangleBackground = () => {
    const slide = activeSlide
    if (!slide || selectedBackgroundBlocks.length === 0) return

    const currentSlide = motionDocument.slides[slide.id]
    const decorations = { ...(currentSlide?.decorations ?? {}) }
    selectedBackgroundBlocks.forEach((block) => delete decorations[block.id])
    const slides = { ...motionDocument.slides }
    if ((currentSlide?.steps.length ?? 0) === 0 && Object.keys(decorations).length === 0) {
      delete slides[slide.id]
    } else {
      slides[slide.id] = {
        steps: currentSlide?.steps ?? [],
        decorations,
      }
    }
    setMotionDocument(motionDocumentSchema.parse({ ...motionDocument, slides }))
    setEditingDecoration(null)
    setIsShapeMenuOpen(false)
    setDiagnostic('')
  }

  const updateContentDecoration = (blockId: string, decoration: MotionDecoration) => {
    if (!activeSlide) return
    const currentSlide = motionDocument.slides[activeSlide.id]
    if (!currentSlide?.decorations[blockId]) return

    try {
      setMotionDocument(motionDocumentSchema.parse({
        ...motionDocument,
        slides: {
          ...motionDocument.slides,
          [activeSlide.id]: {
            ...currentSlide,
            decorations: { ...currentSlide.decorations, [blockId]: decoration },
          },
        },
      }))
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法更新矩形背景。')
    }
  }

  const updateContentBlockPositions = (
    updates: Readonly<Record<string, ContentBlockPosition>>,
  ) => {
    if (!activeSlide) return
    const positions = { ...(motionDocument.contentPositions[activeSlide.id] ?? {}) }
    for (const [blockId, position] of Object.entries(updates)) {
      if (position.offsetX === 0 && position.offsetY === 0 && position.heightPercent === undefined) {
        delete positions[blockId]
      }
      else positions[blockId] = position
    }
    const contentPositions = { ...motionDocument.contentPositions }
    if (Object.keys(positions).length === 0) delete contentPositions[activeSlide.id]
    else contentPositions[activeSlide.id] = positions

    try {
      setMotionDocument(motionDocumentSchema.parse({
        ...motionDocument,
        contentPositions,
      }))
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法移动所选内容。')
    }
  }

  const saveCurrentDecorationAsComponent = async () => {
    const slide = activeSlide
    const editor = editorViewRef.current
    const blockId = editingDecoration?.blockId
    const decoration = blockId ? activeMotionDecorations[blockId] : undefined
    const block = slide?.contentBlocks?.find((item) => item.id === blockId)
    if (!project || !slide || !editor || !blockId || !decoration || !block) {
      setDiagnostic('请先打开项目并选中已添加矩形背景的内容块。')
      return
    }

    const source = editor.state.doc.toString()
    if (block.sourceRange.end > source.length) {
      setDiagnostic('内容源码范围已失效，请重新选择后再保存形状组件。')
      return
    }

    const selectedSource = source.slice(block.sourceRange.start, block.sourceRange.end)
    if (!selectedSource.trim()) {
      setDiagnostic('所选内容为空，无法保存为形状组件。')
      return
    }

    setIsSavingShapeComponent(true)
    try {
      const color = decoration.customColor ?? theme.colors[decoration.colorToken]
      const componentId = crypto.randomUUID()
      const hasMotionTarget = hasContentBlockMotionTarget(motionDocument, blockId)
      const componentLayout = {
        offsetX: decoration.offsetX,
        offsetY: decoration.offsetY,
        widthPercent: decoration.widthPercent,
        minHeightPercent: decoration.minHeightPercent,
        paddingEm: decoration.paddingEm,
      }
      const replacement = wrapInComponentDirective({ id: componentId, type: 'shape' }, selectedSource)
      const applyShapeComponent = (document: string) => {
        const updated = replaceContentSourceRange(
          document,
          block.sourceRange,
          selectedSource,
          replacement,
        )
        return !hasMotionTarget && isContentAnchorId(blockId)
          ? removeContentAnchor(updated, blockId)
          : updated
      }
      const updatedSource = applyShapeComponent(source)
      const savedComponent = await saveShapeComponentFromDecoration(
        componentRepository,
        { color, opacity: decoration.opacity, layout: componentLayout },
        () => componentId,
      )
      let updatedSourceAfterSave = updatedSource
      const currentSource = editor.state.doc.toString()
      if (currentSource !== source) {
        const rangeIsCurrent = block.sourceRange.end <= currentSource.length
          && currentSource.slice(block.sourceRange.start, block.sourceRange.end) === selectedSource
        if (!rangeIsCurrent) {
          await componentRepository.delete(savedComponent.id)
          throw new Error('内容在保存过程中发生变化，形状组件已取消创建，请重新尝试。')
        }
        updatedSourceAfterSave = applyShapeComponent(currentSource)
      }

      editor.dispatch({
        changes: {
          from: 0,
          to: editor.state.doc.length,
          insert: updatedSourceAfterSave,
        },
      })
      setComponents((current) => (
        [...current.filter((item) => item.id !== savedComponent.id), savedComponent]
          .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
      ))
      setMotionDocument((current) => {
        const slideMotion = current.slides[slide.id]
        if (!slideMotion?.decorations[blockId]) return current
        const decorations = { ...slideMotion.decorations }
        delete decorations[blockId]
        const slides = { ...current.slides }
        if (slideMotion.steps.length === 0 && Object.keys(decorations).length === 0) {
          delete slides[slide.id]
        } else {
          slides[slide.id] = { ...slideMotion, decorations }
        }
        return motionDocumentSchema.parse({ ...current, slides })
      })
      setEditingDecoration(null)
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : String(error))
    } finally {
      setIsSavingShapeComponent(false)
    }
  }

  const editContentDecoration = (blockId: string) => {
    if (!activeSlide || !motionDocument.slides[activeSlide.id]?.decorations[blockId]) {
      setDiagnostic('该内容块没有可编辑的矩形。')
      return
    }
    setEditingDecoration({ slideId: activeSlide.id, blockId })
    setIsShapeMenuOpen(false)
    setDiagnostic('')
  }

  const removeMotionStep = (stepId: string) => {
    if (!activeSlide) return
    try {
      setMotionDocument(removeMotionStepFromDocument(motionDocument, activeSlide.id, stepId))
      if (
        motionStepSelection?.slideId === activeSlide.id
        && motionStepSelection.stepId === stepId
      ) {
        setMotionStepSelection(null)
      }
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法删除动效步骤。')
    }
  }

  const changeMotionStepEffect = (stepId: string, effect: MotionEffectId) => {
    if (!activeSlide) return
    try {
      setMotionDocument(updateMotionStepEffect(
        motionDocument,
        activeSlide.id,
        stepId,
        effect,
      ))
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法更新动效步骤。')
    }
  }

  const changeMotionStepTrigger = (stepId: string, trigger: MotionTrigger) => {
    if (!activeSlide) return
    try {
      setMotionDocument(updateMotionStepTrigger(
        motionDocument,
        activeSlide.id,
        stepId,
        trigger,
      ))
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法更新动效触发方式。')
    }
  }

  const editContentBlock = (block: ContentBlock) => {
    const editor = editorViewRef.current
    if (!editor) {
      setDiagnostic('Markdown 编辑器尚未就绪，无法编辑内容。')
      return
    }
    const source = editor.state.doc.toString()
    if (block.sourceRange.end > source.length) {
      setDiagnostic('内容源码范围已失效，请重新解析文档后再编辑。')
      return
    }
    const editable = getPlainTextContentEdit(source, block)
    if (!editable) {
      selectContentBlock(block)
      setDiagnostic('该内容包含 Markdown 格式或复杂结构，已定位到源码编辑器，请在那里修改。')
      return
    }
    setSelectedContentBlockId(block.id)
    setContentBlockSelection({ slideId: activeSlide?.id ?? null, ids: new Set([block.id]) })
    setDiagnostic('')
    setContentEditDraft({
      range: block.sourceRange,
      expectedText: source.slice(block.sourceRange.start, block.sourceRange.end),
      prefix: editable.prefix,
      value: editable.value,
      suffix: editable.suffix,
    })
  }

  const applyContentEdit = () => {
    if (!contentEditDraft) return
    const editor = editorViewRef.current
    if (!editor) {
      setDiagnostic('Markdown 编辑器尚未就绪，无法写回内容。')
      return
    }
    try {
      const replacement = createPlainTextContentReplacement(
        contentEditDraft.prefix,
        contentEditDraft.value,
        contentEditDraft.suffix,
      )
      replaceContentSourceRange(
        editor.state.doc.toString(),
        contentEditDraft.range,
        contentEditDraft.expectedText,
        replacement,
      )
      const cursor = contentEditDraft.range.start + replacement.length
      editor.dispatch({
        changes: {
          from: contentEditDraft.range.start,
          to: contentEditDraft.range.end,
          insert: replacement,
        },
        selection: { anchor: cursor },
        effects: EditorView.scrollIntoView(cursor, { y: 'center' }),
      })
      editor.focus()
      setContentEditDraft(null)
      setSelectedContentBlockId(null)
      setContentBlockSelection({ slideId: activeSlide?.id ?? null, ids: new Set() })
      setDiagnostic('')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '无法写回预览编辑内容。')
    }
  }

  const handleContentBlockCopy = (event: ReactClipboardEvent<HTMLElement>) => {
    const editor = editorViewRef.current
    const target = event.target
    if (
      contentMode !== 'basic'
      || contentEditDraft
      || !editor
      || !(target instanceof Node)
      || !editor.dom.contains(target)
    ) {
      copiedContentBlockSourceRef.current = null
      return
    }

    const block = activeSlide?.contentBlocks?.find(({ id }) => id === selectedContentBlockId)
    const selection = editor.state.selection.main
    if (
      !block
      || selection.empty
      || selection.from !== block.sourceRange.start
      || selection.to !== block.sourceRange.end
    ) {
      copiedContentBlockSourceRef.current = null
      return
    }

    const source = editor.state.doc.sliceString(block.sourceRange.start, block.sourceRange.end)
    copiedContentBlockSourceRef.current = source
    event.clipboardData.setData('text/plain', source)
    event.preventDefault()
  }

  const handleContentBlockPaste = (event: ReactClipboardEvent<HTMLElement>) => {
    const editor = editorViewRef.current
    const target = event.target
    if (
      contentMode !== 'basic'
      || contentEditDraft
      || !editor
      || !(target instanceof Node)
      || !editor.dom.contains(target)
    ) return

    const copiedSource = copiedContentBlockSourceRef.current
    if (!copiedSource || event.clipboardData.getData('text/plain') !== copiedSource) return
    const block = activeSlide?.contentBlocks?.find(({ id }) => id === selectedContentBlockId)
    if (!block) return

    const source = editor.state.doc.toString()
    if (block.sourceRange.end > source.length) {
      event.preventDefault()
      setDiagnostic('内容源码范围已失效，请重新选择内容块后粘贴。')
      return
    }

    try {
      const duplicate = duplicateContentBlockSource(copiedSource)
      const insertion = createContentBlockDuplicateInsertion(
        source,
        block.sourceRange.end,
        duplicate,
      )
      event.preventDefault()
      editor.dispatch({
        changes: {
          from: block.sourceRange.end,
          to: block.sourceRange.end,
          insert: insertion.insert,
        },
        selection: {
          anchor: insertion.duplicateStart,
          head: insertion.duplicateStart + duplicate.length,
        },
        effects: EditorView.scrollIntoView(insertion.duplicateStart, { y: 'center' }),
      })
      const persistentId = duplicate.match(
        /<!--\s*markdeck:element\s+id="([^"]+)"\s*-->/,
      )?.[1]
      const selectedBlockId = persistentId ?? `source-${insertion.duplicateStart}`
      setSelectedContentBlockId(selectedBlockId)
      setContentBlockSelection({
        slideId: activeSlide?.id ?? null,
        ids: new Set([selectedBlockId]),
      })
      setDiagnostic('')
    } catch (error) {
      event.preventDefault()
      setDiagnostic(error instanceof Error ? error.message : '无法粘贴内容块副本。')
    }
  }

  const navigate = useCallback((direction: -1 | 1) => {
    const targetIndex = Math.max(
      0,
      Math.min(activeSlideIndex + direction, (presentation?.slides.length ?? 1) - 1),
    )
    const targetSlide = presentation?.slides[targetIndex]
    setActiveSlideIndex(targetIndex)
    updatePlaybackPosition({
      slideId: targetSlide?.id ?? null,
      stepIndex: -1,
      restoreSteps: false,
    })
  }, [activeSlideIndex, presentation, updatePlaybackPosition])

  const startPresentation = () => {
    if (!presentation || !activeSlide) return
    try {
      presentation.slides.forEach((slide) => {
        validateMotionTargets(
          slide,
          motionDocument.slides[slide.id]?.steps ?? noMotionSteps,
          motionDocument.slides[slide.id]?.decorations ?? noMotionDecorations,
        )
      })
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : '动效目标校验失败。')
      return
    }
    setDiagnostic('')
    updatePlaybackPosition({ slideId: activeSlide.id, stepIndex: -1, restoreSteps: false })
    if (!document.documentElement.requestFullscreen) {
      setDiagnostic('浏览器不支持网页全屏；可使用浏览器自身的全屏功能。')
      setIsPlaying(true)
      return
    }
    setIsPlaying(true)
    document.documentElement.requestFullscreen().catch((error: unknown) => {
      setIsPlaying(false)
      setDiagnostic(
        error instanceof Error
          ? `全屏请求失败：${error.message}`
          : '网页全屏请求失败，可使用浏览器自身的全屏功能。',
      )
    })
  }

  const advancePlayback = useCallback(async () => {
    if (!activeSlide || !presentation || playbackTransitionRef.current) return
    const nextGroup = findNextMotionPlaybackGroup(activeMotionGroups, playbackStepIndex)
    if (nextGroup) {
      const prepared = motionPlaybackRef.current
      if (prepared?.slideId !== activeSlide.id || !prepared.playback) {
        setDiagnostic(prepared?.error ?? '当前幻灯片的动效尚未准备好。')
        return
      }

      const lastStepIndex = nextGroup.stepIndexes[nextGroup.stepIndexes.length - 1]!
      const groupsToPlay = [
        nextGroup,
        ...getAutomaticMotionPlaybackGroups(activeMotionGroups, lastStepIndex),
      ]
      const epoch = ++playbackEpochRef.current
      playbackTransitionRef.current = true
      try {
        for (const group of groupsToPlay) {
          await prepared.playback.playSteps(group.stepIndexes)
          if (playbackEpochRef.current === epoch) {
            updatePlaybackPosition({
              slideId: activeSlide.id,
              stepIndex: group.stepIndexes[group.stepIndexes.length - 1]!,
              restoreSteps: false,
            })
            setDiagnostic('')
          }
        }
      } catch (error) {
        if (
          playbackEpochRef.current === epoch
          && !(error instanceof DOMException && error.name === 'AbortError')
        ) {
          setDiagnostic(error instanceof Error ? error.message : '动效播放失败。')
        }
      } finally {
        if (playbackEpochRef.current === epoch) playbackTransitionRef.current = false
      }
      return
    }

    if (activeSlideIndex < presentation.slides.length - 1) navigate(1)
  }, [
    activeMotionGroups,
    activeSlide,
    activeSlideIndex,
    navigate,
    playbackStepIndex,
    presentation,
    updatePlaybackPosition,
  ])

  const previousPlaybackPage = useCallback(() => {
    if (!presentation || activeSlideIndex <= 0 || playbackTransitionRef.current) return
    navigate(-1)
  }, [activeSlideIndex, navigate, presentation])

  const exportHtml = async () => {
    if (!presentation) return
    setIsExporting(true)
    setDiagnostic('')
    try {
      const { downloadPresentation } = await import('./exporter/exportHtml')
      await downloadPresentation(
        presentation,
        theme,
        project?.assets ?? {},
        previewComponents,
        shapeGraphics,
        motionDocument,
      )
      setDiagnostic('已导出 MarkDeck 演示包。')
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : 'HTML 导出失败。')
    } finally {
      setIsExporting(false)
    }
  }

  useLayoutEffect(() => {
    if (!isPlaying || !activeSlide) {
      motionPlaybackRef.current?.playback?.cancel()
      motionPlaybackRef.current = null
      return
    }

    const slideNode = presentationStageRef.current?.querySelector<HTMLElement>('.presentation-slide')
    if (!slideNode) {
      motionPlaybackRef.current = {
        slideId: activeSlide.id,
        playback: null,
        error: '播放器画布尚未就绪。',
      }
      return
    }

    let playback: SlideMotionPlayback
    try {
      playback = prepareSlideMotionPlayback(slideNode, activeMotionSteps)
      motionPlaybackRef.current = { slideId: activeSlide.id, playback }
    } catch (error) {
      motionPlaybackRef.current = {
        slideId: activeSlide.id,
        playback: null,
        error: error instanceof Error ? error.message : '无法准备当前页动效。',
      }
      return
    }

    const position = playbackPositionRef.current
    const restoredStepIndex = position.slideId === activeSlide.id
      && position.restoreSteps
      && position.stepIndex >= 0
      ? Math.min(position.stepIndex, activeMotionSteps.length - 1)
      : -1
    const restoredGroups = activeMotionGroups.filter((group) => (
      position.restoreSteps
      && group.stepIndexes[0]! <= restoredStepIndex
    ))
    const lastRestoredStepIndex = restoredGroups.at(-1)?.stepIndexes.at(-1) ?? -1
    const groupsToPlay = [
      ...restoredGroups,
      ...getAutomaticMotionPlaybackGroups(activeMotionGroups, lastRestoredStepIndex),
    ]
    if (groupsToPlay.length > 0) {
      const epoch = ++playbackEpochRef.current
      playbackTransitionRef.current = true
      void (async () => {
        try {
          for (const group of groupsToPlay) {
            await playback.playSteps(group.stepIndexes)
            if (playbackEpochRef.current === epoch) {
              updatePlaybackPosition({
                slideId: activeSlide.id,
                stepIndex: group.stepIndexes[group.stepIndexes.length - 1]!,
                restoreSteps: false,
              })
            }
          }
        } catch (error) {
          if (
            playbackEpochRef.current === epoch
            && !(error instanceof DOMException && error.name === 'AbortError')
          ) {
            setDiagnostic(error instanceof Error ? error.message : '无法恢复当前页动效进度。')
          }
        } finally {
          if (playbackEpochRef.current === epoch) playbackTransitionRef.current = false
        }
      })()
    }

    return () => {
      playbackEpochRef.current += 1
      playbackTransitionRef.current = false
      playback.cancel()
      if (motionPlaybackRef.current?.playback === playback) {
        motionPlaybackRef.current = null
      }
    }
  }, [activeMotionGroups, activeMotionSteps, activeSlide, isPlaying, updatePlaybackPosition])

  useEffect(() => {
    if (!isPlaying) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable="true"]')) {
        return
      }
      if (event.key === 'ArrowRight' || event.code === 'Space') {
        event.preventDefault()
        void advancePlayback()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        previousPlaybackPage()
      } else if (event.key === 'Home') {
        navigateToIndex(0)
      } else if (event.key === 'End') {
        navigateToIndex((presentation?.slides.length ?? 1) - 1)
      } else if (event.key === 'Escape') {
        setIsPlaying(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [
    advancePlayback,
    isPlaying,
    navigateToIndex,
    presentation?.slides.length,
    previousPlaybackPage,
  ])

  if (isPlaying && activeSlide && presentation) {
    return (
      <main
        ref={presentationStageRef}
        className="presentation-mode"
        onClick={(event) => {
          if (
            event.target instanceof Element
            && event.target.closest('button,a,input,textarea,select')
          ) return
          void advancePlayback()
        }}
      >
        {(diagnostic || presentation?.contentIssues?.[0] || presentation?.componentIssues?.[0]) && (
          <div className="presentation-notice" role="status">
            {diagnostic || presentation?.contentIssues?.[0] || presentation?.componentIssues?.[0]}
          </div>
        )}
        <PageTransitionStage
          slideId={activeSlide.id}
          slideIndex={activeSlideIndex}
          effect={pageTransition.effect}
          durationMs={pageTransition.durationMs}
        >
          <SlideView
            slide={activeSlide}
            presentation={presentation}
            theme={theme}
            assets={project?.assets}
            components={previewComponents}
            shapeGraphicInstances={shapeGraphics.slides[activeSlide.id]?.instances}
            contentBlockDecorations={activeMotionDecorations}
            contentBlockPositions={activeContentBlockPositions}
            onNavigate={navigateTo}
          />
        </PageTransitionStage>
        <div className="presentation-controls" aria-label="演示步骤控制">
          <button
            type="button"
            aria-label="上一页"
            disabled={activeSlideIndex <= 0}
            onClick={previousPlaybackPage}
          >
            <ChevronLeft size={17} /> 上一页
          </button>
          <span aria-live="polite">
            {activeMotionSteps.length > 0
              ? `动效 ${Math.max(0, playbackStepIndex + 1)} / ${activeMotionSteps.length}`
              : `第 ${activeSlideIndex + 1} / ${presentation.slides.length} 页`}
          </span>
          <button
            type="button"
            aria-label="下一步"
            disabled={
              playbackStepIndex >= activeMotionSteps.length - 1
              && activeSlideIndex >= presentation.slides.length - 1
            }
            onClick={() => { void advancePlayback() }}
          >
            下一步 <ChevronRight size={17} />
          </button>
        </div>
      </main>
    )
  }

  if (!project && (isDesktop || !usingBrowserExample)) {
    return (
      <ProjectHome
          appearance={appearance}
          onToggleAppearance={() => setAppearance(appearance === 'light' ? 'dark' : 'light')}
          isBusy={isProjectBusy}
          error={!canManageProjects
            ? '此浏览器不支持目录读写。请使用最新版 Chrome 或 Edge，并通过 localhost 或 HTTPS 打开。'
            : diagnostic}
          projectAccessAvailable={canManageProjects}
          recentProjects={isDesktop ? recentProjects : []}
          onCreate={performCreateProject}
          onOpen={performOpenProject}
          onOpenRecent={performOpenRecentProject}
          onRemoveRecent={removeRecentProject}
          onContinueExample={!isDesktop ? () => setUsingBrowserExample(true) : undefined}
        />
    )
  }

  return (
    <main
      className={`app-shell appearance-${appearance}`}
      onCopyCapture={handleContentBlockCopy}
      onPasteCapture={handleContentBlockPaste}
    >
      <AppTitleBar className="topbar">
        <a className="brand" href="#" aria-label="MarkDeck 首页">
          <span className="brand-mark">M</span>
          <strong>MarkDeck</strong>
        </a>
        <div className="document-status">
          <FileText size={16} />
          <span>{project?.manifest.mainDocument ?? 'lesson.md'}</span>
          <span className={`saved-dot${isDirty ? ' is-dirty' : ''}`} />
          <span>{storageDiagnostic || (project
            ? (isDirty ? '有未保存的更改' : '项目已保存')
            : isDesktop ? '项目未打开' : '浏览器草稿已保存')}</span>
        </div>
        <div className="topbar-actions">
          {canManageProjects && project && (
            <button
              className="button button-secondary"
              type="button"
              aria-label="下一页"
              disabled={!isDirty || isSaving}
              onClick={() => void saveCurrentProject()}
              title="保存项目 (⌘/Ctrl+S)"
            >
              <Save size={16} /> {isSaving ? '正在保存…' : '保存'}
            </button>
          )}
          <button
            className="icon-button"
            type="button"
            title={appearance === 'light' ? '切换到暗色界面' : '切换到亮色界面'}
            onClick={() => setAppearance(appearance === 'light' ? 'dark' : 'light')}
          >
            {appearance === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          {activity === 'content' && (
            <div className="content-mode-menu" ref={contentModeMenuRef}>
              <button
                ref={contentModeButtonRef}
                className="button button-secondary content-mode-trigger"
                type="button"
                aria-expanded={isContentModeMenuOpen}
                aria-controls="content-mode-options"
                aria-label={`切换工作区模式，当前为${contentMode === 'basic' ? '基础' : '动效'}`}
                title="切换基础/动效工作区"
                onClick={() => setIsContentModeMenuOpen((open) => !open)}
              >
                <LayoutGrid size={15} />
                <span>{contentMode === 'basic' ? '基础' : '动效'}</span>
                <ChevronDown size={13} />
              </button>
              {isContentModeMenuOpen && (
                <div className="content-mode-options" id="content-mode-options" role="group" aria-label="选择编辑模式">
                  <button
                    type="button"
                    aria-pressed={contentMode === 'basic'}
                    className={contentMode === 'basic' ? 'active' : ''}
                    onClick={() => selectContentMode('basic')}
                  >
                    <span>基础</span>
                    {contentMode === 'basic' && <Check size={14} />}
                  </button>
                  <button
                    type="button"
                    aria-pressed={contentMode === 'motion'}
                    className={contentMode === 'motion' ? 'active' : ''}
                    onClick={() => selectContentMode('motion')}
                  >
                    <span>动效</span>
                    {contentMode === 'motion' && <Check size={14} />}
                  </button>
                </div>
              )}
            </div>
          )}
          <button className="button button-secondary" type="button" onClick={startPresentation}>
            <Play size={16} /> 预览播放
          </button>
          <button
            className="button button-primary"
            type="button"
            disabled={isExporting || !presentation}
            onClick={() => void exportHtml()}
          >
            <ArrowDownToLine size={16} /> {isExporting ? '正在导出…' : '导出 HTML'}
          </button>
        </div>
      </AppTitleBar>

      <div className="workspace">
        <nav className="activity-bar" aria-label="工作区">
          <button
            type="button"
            className={activity === 'project' ? 'active' : ''}
            onClick={() => setActivity('project')}
          >
            <Folder size={19} /><span>项目</span>
          </button>
          <button
            type="button"
            className={activity === 'content' ? 'active' : ''}
            onClick={() => setActivity('content')}
          >
            <FileText size={19} /><span>内容</span>
          </button>
          <button
            type="button"
            className={activity === 'theme' ? 'active' : ''}
            onClick={() => setActivity('theme')}
          >
            <Palette size={19} /><span>主题</span>
          </button>
          <button
            type="button"
            className={activity === 'components' ? 'active' : ''}
            onClick={() => setActivity('components')}
          >
            <Boxes size={19} /><span>组件</span>
          </button>
        </nav>

        {activity !== 'theme' && activity !== 'components' && <aside className="navigation-panel">
          <div className="panel-heading">
            <strong>{activity === 'project' ? '项目文件' : '幻灯片页面'}</strong>
            {activity === 'content' && (
              <div className="slide-view-toggle" role="group" aria-label="幻灯片视图">
                <button
                  type="button"
                  aria-label="列表视图"
                  aria-pressed={slideViewMode === 'list'}
                  title="列表视图"
                  onClick={() => setSlideViewMode('list')}
                >
                  <LayoutList size={15} />
                </button>
                <button
                  type="button"
                  aria-label="缩略图视图"
                  aria-pressed={slideViewMode === 'thumbnails'}
                  title="缩略图视图"
                  onClick={() => setSlideViewMode('thumbnails')}
                >
                  <LayoutGrid size={15} />
                </button>
              </div>
            )}
          </div>
          {activity === 'project' ? (
            canManageProjects && project ? (
              <>
                <div className="project-file-actions">
                  <button type="button" className="button button-secondary" onClick={() => setShowProjectHome(true)}>新建项目</button>
                  <button type="button" className="button button-secondary" onClick={performOpenProject}>打开项目</button>
                </div>
                <div className="file-tree">
                  <div><Folder size={16} /> {project.manifest.name}</div>
                  <div className="file-selected"><FileText size={16} /> {project.manifest.mainDocument}</div>
                  <div><Folder size={16} /> themes</div>
                  <div className="tree-child">{project.manifest.defaultTheme.split('/').at(-1)}</div>
                  <div><Folder size={16} /> layouts</div>
                  <div className="tree-child">cover.yaml</div>
                  <div><Folder size={16} /> assets</div>
                </div>
              </>
            ) : canManageProjects ? (
              <>
                <div className="project-file-actions">
                  <button type="button" className="button button-secondary" onClick={() => setShowProjectHome(true)}>新建项目</button>
                  <button type="button" className="button button-secondary" onClick={performOpenProject}>打开项目</button>
                </div>
                <div className="coming-soon">
                  <Folder size={22} />
                  <p>尚未打开项目</p>
                  <span>新建项目或打开已有项目后开始编辑</span>
                </div>
              </>
            ) : (
              <div className="file-tree">
                <div><Folder size={16} /> examples</div>
                <div className="file-selected"><FileText size={16} /> lesson.md</div>
                <div><Folder size={16} /> themes</div>
                <div className="tree-child">classroom.yaml</div>
                <div><Folder size={16} /> layouts</div>
                <div className="tree-child">cover.yaml</div>
                <div><Folder size={16} /> assets</div>
              </div>
            )
          ) : (
            <div className={slideViewMode === 'list' ? 'slide-list' : 'slide-thumbnail-list'}>
              {presentation?.slides.map((slide, index) => (
                slideViewMode === 'list' ? (
                  <button
                    type="button"
                    key={slide.id}
                    className={index === activeSlideIndex ? 'selected' : ''}
                    aria-pressed={index === activeSlideIndex}
                    onClick={() => setActiveSlideIndex(index)}
                  >
                    <span className="slide-number">{String(index + 1).padStart(2, '0')}</span>
                    <span>{getSlideLabel(slide)}</span>
                  </button>
                ) : (
                  <SlideThumbnail
                    key={slide.id}
                    slide={slide}
                    index={index}
                    label={getSlideLabel(slide)}
                    selected={index === activeSlideIndex}
                    presentation={presentation}
                    theme={theme}
                    assets={project?.assets}
                    components={previewComponents}
                    shapeGraphics={shapeGraphics}
                    onSelect={() => setActiveSlideIndex(index)}
                  />
                )
              ))}
            </div>
          )}
        </aside>}

        {activity === 'content' ? (
          <section
            className="editor-panel"
            aria-label={contentMode === 'basic' ? 'Markdown 编辑器' : '动效工作区'}
          >
            <div className="pane-header">
              <FileText size={16} />
              <span>{project?.manifest.mainDocument ?? 'lesson.md'}</span>
              <span className={`tab-unsaved${isDirty ? ' is-dirty' : ''}`} title={project ? (isDirty ? '尚未保存到项目' : '项目文档已保存') : '自动保存到浏览器草稿'} />
            </div>
            {(
              <div className="editor-tool-layer" ref={editorToolsRef}>
                <div className="editor-tool-rail" role="group" aria-label="页面工具">
                  <button
                    type="button"
                    className={isShapeMenuOpen ? 'active' : ''}
                    aria-expanded={isShapeMenuOpen}
                    aria-controls="editor-shape-menu"
                    aria-label="形状"
                    title="添加形状"
                    onClick={() => {
                      setActiveEditorTool(null)
                      setIsShapeMenuOpen((open) => !open)
                    }}
                  >
                    <Shapes size={16} />
                  </button>
                  {contentMode === 'basic' && (
                    <>
                  <button
                    type="button"
                    className={activeEditorTool === 'content' ? 'active' : ''}
                    aria-expanded={activeEditorTool === 'content'}
                    aria-controls="editor-tool-panel"
                    aria-label="内容"
                    title="内容"
                    onClick={() => {
                      setIsShapeMenuOpen(false)
                      setActiveEditorTool((active) => active === 'content' ? null : 'content')
                    }}
                  >
                    <Boxes size={16} />
                  </button>
                  <button
                    type="button"
                    className={activeEditorTool === 'pagination' ? 'active' : ''}
                    aria-expanded={activeEditorTool === 'pagination'}
                    aria-controls="editor-tool-panel"
                    aria-label="分页"
                    title="分页"
                    onClick={() => {
                      setIsShapeMenuOpen(false)
                      setActiveEditorTool((active) => active === 'pagination' ? null : 'pagination')
                    }}
                  >
                    <FilePlus size={16} />
                  </button>
                    </>
                  )}
                </div>
                {isShapeMenuOpen && (
                  <div className="editor-tool-panel editor-shape-menu" id="editor-shape-menu">
                    <div className="editor-tools-section-title"><Shapes size={14} /><span>添加形状</span></div>
                    <button
                      type="button"
                      className="editor-shape-option"
                      disabled={selectedBackgroundBlocks.length === 0}
                      onClick={addRectangleBackground}
                    >
                      <Square size={14} /> 矩形背景
                    </button>
                    <div className="editor-tools-section-title"><Boxes size={14} /><span>页面形状组合</span></div>
                    {project ? (
                      <>
                        <ThemedSelect
                          ariaLabel="选择要添加到当前页的形状组合"
                          value={shapeComponentToPlaceId}
                          placeholder={previewComponents.some((component) => component.type === 'shape')
                            ? '选择形状组合'
                            : '暂无形状组合'}
                          options={previewComponents
                            .filter((component) => component.type === 'shape')
                            .map((component) => ({
                              value: component.id,
                              label: component.name,
                            }))}
                          onValueChange={setShapeComponentToPlaceId}
                          disabled={!previewComponents.some((component) => component.type === 'shape')}
                        />
                        <button
                          type="button"
                          className="editor-shape-option"
                          disabled={!shapeComponentToPlaceId || !activeSlide?.sourceRange}
                          onClick={() => addShapeComponentToActiveSlide(shapeComponentToPlaceId)}
                        >
                          <Plus size={14} /> 添加到当前页
                        </button>
                        {!activeSlide?.sourceRange && (
                          <p className="editor-tools-empty">封面和目录页暂不支持页面级形状组合。</p>
                        )}
                      </>
                    ) : (
                      <p className="editor-tools-empty">打开项目后可将形状组合作为独立页面图形添加。</p>
                    )}
                    {selectedBackgroundBlocks.length === 0 && (
                      <p className="editor-tools-empty">先在预览中选择一个或多个内容块。</p>
                    )}
                    {selectedBlocksHaveBackground && (
                      <button
                        type="button"
                        className="editor-shape-option"
                        onClick={removeRectangleBackground}
                      >
                        移除矩形背景
                      </button>
                    )}
                  </div>
                )}
                {activeEditorTool && contentMode === 'basic' && (
                  <div className="editor-tool-panel" id="editor-tool-panel">
                    {activeEditorTool === 'content' ? (
                      <section className="editor-tools-section" aria-label="内容组件">
                        {project ? (
                          <>
                            <div className="editor-tools-section-title"><Boxes size={14} /><span>内容组件</span></div>
                            <ThemedSelect
                              ariaLabel="选择组件并应用"
                              contentClassName="editor-content-component-select"
                              value=""
                              placeholder={previewComponents.length === 0 ? '暂无可用组件' : '选择组件并应用'}
                              options={previewComponents.map((component) => ({
                                value: component.id,
                                label: `${getReusableComponentTypeLabel(component.type)} · ${component.name}`,
                              }))}
                              onValueChange={applyComponentToSelection}
                              disabled={previewComponents.length === 0}
                            />
                          </>
                        ) : (
                          <p className="editor-tools-empty">打开项目后可应用已保存的内容组件。</p>
                        )}
                      </section>
                    ) : (
                      <section className="editor-tools-section" aria-label="分页设置">
                        <div className="editor-tools-section-title"><Plus size={14} /><span>插入分页</span></div>
                        <label className="editor-tools-field">
                          <span>新页布局</span>
                          <ThemedSelect
                            ariaLabel="分页后的页面布局"
                            value={
                              theme.layouts[pageBreakLayout]?.pageType === 'content'
                                ? `${pageBreakLayoutValuePrefix}${pageBreakLayout}`
                                : defaultPageBreakLayoutValue
                            }
                            options={[
                              { value: defaultPageBreakLayoutValue, label: '正文默认布局' },
                              ...Object.values(theme.layouts)
                                .filter((layout) => layout.pageType === 'content')
                                .map((layout) => ({
                                  value: `${pageBreakLayoutValuePrefix}${layout.id}`,
                                  label: `${layout.name}${theme.layoutDefaults.content === layout.id ? '（默认）' : ''}`,
                                })),
                            ]}
                            onValueChange={(value) => {
                              setPageBreakLayout(
                                value === defaultPageBreakLayoutValue
                                  ? ''
                                  : value.slice(pageBreakLayoutValuePrefix.length),
                              )
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className="button button-secondary editor-tools-page-break"
                          onClick={insertPageBreak}
                          title="在光标所在行之后插入新页分页标记"
                        >
                          <Plus size={14} /> 插入分页符
                        </button>
                      </section>
                    )}
                  </div>
                )}
              </div>
            )}
            <CodeMirror
              value={markdownText}
              className={`markdown-editor-cm${contentMode === 'motion' ? ' is-hidden' : ''}`}
              theme={appearance}
              extensions={[
                markdown(),
                scrollPastEnd(),
                EditorView.domEventHandlers({
                  click: (event, view) => {
                    if (!(event.target instanceof Element) || !event.target.closest('.cm-content')) return false
                    const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
                    if (position === null || !presentation) return false
                    const slideIndex = findSlideIndexAtSourcePosition(presentation.slides, position)
                    if (slideIndex !== undefined) setActiveSlideIndex(slideIndex)
                    return false
                  },
                }),
              ]}
              onChange={saveDraft}
              onCreateEditor={(view) => { editorViewRef.current = view }}
              aria-label="Markdown 源码"
            />
            {contentMode === 'motion' && (
              <div className="motion-workbench">
                <p className="motion-workbench-intro">
                  选择右侧预览中的内容块后添加步骤。选中步骤后可切换该步骤动效；未选中时，动效选项用于新步骤。每页首步默认自动，后续步骤默认点击。首次添加会为内容块写入稳定 UUID 锚点。
                </p>
                <section className="motion-workbench-section" aria-label="步骤效果">
                  <h3>
                    {activeSelectedMotionStep
                      ? `步骤 ${activeMotionSteps.findIndex((step) => step.id === activeSelectedMotionStep.id) + 1} 动效`
                      : '新步骤效果'}
                  </h3>
                  <div
                    className="motion-effect-options"
                    role="group"
                    aria-label={activeSelectedMotionStep ? '当前步骤动效' : '新步骤效果'}
                  >
                    {motionEffectIds.map((effect) => (
                      <button
                        key={effect}
                        type="button"
                        aria-pressed={(activeSelectedMotionStep?.effect ?? motionEffect) === effect}
                        className={(activeSelectedMotionStep?.effect ?? motionEffect) === effect ? 'active' : ''}
                        onClick={() => {
                          if (activeSelectedMotionStep) {
                            changeMotionStepEffect(activeSelectedMotionStep.id, effect)
                          } else {
                            setMotionEffect(effect)
                          }
                        }}
                      >
                        {motionEffectLabels[effect]}
                      </button>
                    ))}
                  </div>
                  <div className="motion-target-selection">
                    <span>已选择 {selectedMotionBlocks.length} / 32 个目标</span>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={selectedMotionBlocks.length === 0}
                      onClick={() => setMotionSelection({ slideId: activeSlide?.id ?? null, ids: new Set() })}
                    >
                      清除选择
                    </button>
                  </div>
                  <button
                    type="button"
                    className="button button-primary motion-add-step"
                    disabled={selectedMotionBlocks.length === 0 || selectedMotionBlocks.length > 32}
                    onClick={addMotionStep}
                  >
                    添加步骤（{selectedMotionBlocks.length} 个目标）
                  </button>
                </section>
                <section className="motion-workbench-section" aria-label="当前页动效步骤">
                  <h3>当前页步骤（{activeMotionSteps.length}）</h3>
                  {activeMotionSteps.length > 0 ? (
                    <ol className="motion-step-list">
                      {activeMotionSteps.map((step, index) => (
                        <li key={step.id}>
                          <button
                            type="button"
                            className="motion-step-select"
                            aria-pressed={motionStepSelection?.slideId === activeSlide?.id
                              && motionStepSelection?.stepId === step.id}
                            onClick={() => selectMotionStep(step.id)}
                          >
                            <strong>步骤 {index + 1} · {motionEffectLabels[step.effect]}</strong>
                            <small>{step.targets.length} 个目标 · {motionTriggerLabels[step.trigger]}</small>
                          </button>
                          <ThemedSelect
                            ariaLabel={`步骤 ${index + 1} 触发方式`}
                            value={step.trigger}
                            options={index === 0
                              ? motionTriggerOptions.filter((option) => option.value !== 'sync')
                              : motionTriggerOptions}
                            onValueChange={(trigger) => changeMotionStepTrigger(step.id, trigger)}
                          />
                          <button
                            type="button"
                            className="button button-secondary"
                            aria-label={`删除步骤 ${index + 1}`}
                            onClick={() => removeMotionStep(step.id)}
                          >
                            删除
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="motion-empty-state">当前页还没有动效步骤。</p>
                  )}
                </section>
                <p className="motion-workbench-note" role="status">
                  动效会随项目保存；浏览器草稿会自动保存，重开后可继续编辑。
                </p>
              </div>
            )}
          </section>
        ) : activity === 'components' ? (
          <ComponentWorkbench
            components={components}
            componentDrafts={componentDrafts}
            theme={theme}
            isProjectOpen={project !== null}
            onCreate={createComponent}
            onDraftChange={updateComponentDraft}
            onUpdate={updateComponent}
            onDuplicate={duplicateComponent}
            onDelete={removeComponent}
          />
        ) : activity === 'theme' ? (
          <ThemeEditor
            theme={theme}
            onChange={setTheme}
            isDirty={project !== null && isDirty}
            canSave={project !== null}
            assets={project?.assets ?? {}}
            components={previewComponents}
            themes={project?.themes ?? []}
            activeThemePath={project?.manifest.defaultTheme}
            presentation={presentation}
            activeSlide={activeSlide}
            onUpload={uploadThemeAsset}
            onCreateTheme={createProjectTheme}
            onSelectTheme={selectProjectTheme}
            onDuplicateTheme={duplicateProjectTheme}
            onDeleteTheme={deleteProjectTheme}
            onRenameTheme={renameProjectTheme}
          />
        ) : (
          <section className="editor-placeholder">
            <h2>项目</h2>
            <p>项目文件浏览目前为演示占位。</p>
            <button type="button" className="button button-secondary" onClick={() => setActivity('content')}>
              返回内容编辑
            </button>
          </section>
        )}

        {activity !== 'theme' && activity !== 'components' && <section className="preview-panel" aria-label="HTML 实时预览">
          <div className="preview-toolbar">
            <div className="preview-pages">
              <button
                type="button"
                aria-label="上一页"
                disabled={activeSlideIndex <= 0}
                onClick={() => navigate(-1)}
              >
                <ChevronLeft size={17} />
              </button>
              <span>第 {presentation ? activeSlideIndex + 1 : 0} / {presentation?.slides.length ?? 0} 页</span>
              <button
                type="button"
                aria-label="下一页"
                disabled={activeSlideIndex >= (presentation?.slides.length ?? 1) - 1}
                onClick={() => navigate(1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
            {contentMode === 'motion' && (
              <span className="motion-preview-hint">点击单选；按住 Shift 点击可加选或取消</span>
            )}
            <span className="preview-theme">演示主题：{theme.name}</span>
            <button
              type="button"
              className="fullscreen-button"
              onClick={startPresentation}
              title="全屏播放"
            >
              <Maximize size={16} /> 全屏
            </button>
          </div>
          <div
            className="preview-canvas"
            onClick={(event) => {
              if (event.target !== event.currentTarget) return
              clearContentSelection()
              setSelectedShapeGraphicInstanceId(null)
            }}
          >
            {diagnostic && !presentation ? (
              <div className="parse-error" role="alert">{diagnostic}</div>
            ) : activeSlide && presentation ? (
              <SlideView
                slide={activeSlide}
                presentation={presentation}
                theme={theme}
                assets={project?.assets}
                components={previewComponents}
                contentBlockDecorations={activeMotionDecorations}
                contentBlockPositions={activeContentBlockPositions}
                onUpdateContentDecoration={updateContentDecoration}
                onUpdateContentBlockPositions={contentMode === 'basic' ? updateContentBlockPositions : undefined}
                onClearContentSelection={clearContentSelection}
                onNavigate={navigateTo}
                selectedContentBlockId={contentMode === 'basic' ? selectedContentBlockId : null}
                selectedContentBlockIds={contentMode === 'motion'
                  ? selectedMotionTargetIds
                  : contentMode === 'basic' && contentBlockSelection.slideId === activeSlide.id
                    ? contentBlockSelection.ids
                    : undefined}
                shapeGraphicInstances={activeShapeGraphicInstances}
                selectedShapeGraphicInstanceId={selectedShapeGraphicInstanceId}
                interactiveShapeGraphics={contentMode === 'basic'}
                onSelectShapeGraphicInstance={setSelectedShapeGraphicInstanceId}
                onUpdateShapeGraphicInstance={updateActiveShapeGraphicInstance}
                onSelectContentBlock={contentMode === 'basic' ? selectContentBlock : selectMotionTarget}
                onEditContentBlock={contentMode === 'basic' ? editContentBlock : undefined}
                onEditContentDecoration={editContentDecoration}
              />
            ) : (
              <div className="parse-error" role="status">正在解析 Markdown…</div>
            )}
            {selectedShapeGraphicInstance && selectedShapeGraphicComponent?.type === 'shape' && (
              <section className="shape-graphic-properties-panel" role="dialog" aria-label="页面形状组合属性">
                <header className="shape-properties-header">
                  <strong>{selectedShapeGraphicComponent.name}</strong>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setSelectedShapeGraphicInstanceId(null)}
                  >
                    关闭
                  </button>
                </header>
                <p>组件定义由多个页面共享；当前位置、大小和文字只属于当前页面。</p>
                <div className="shape-graphic-text-bindings">
                  {selectedShapeGraphicComponent.shapes
                    .filter((shape) => shape.type === 'rectangle')
                    .map((shape, index) => {
                      const textBinding = selectedShapeGraphicInstance.textBindings.find(
                        (binding) => binding.shapeId === shape.id,
                      )
                      return (
                        <label key={shape.id} className="editor-tools-field">
                          <span>矩形 {index + 1} 文字</span>
                          <textarea
                            maxLength={500}
                            value={textBinding?.text ?? ''}
                            placeholder="此页独有的文字"
                            onChange={(event) => updateShapeGraphicText(
                              selectedShapeGraphicInstance,
                              shape.id,
                              event.currentTarget.value,
                            )}
                          />
                        </label>
                      )
                    })}
                </div>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void detachActiveShapeGraphicInstance()}
                >
                  复制组件并解除共享
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={deleteActiveShapeGraphicInstance}
                >
                  删除此页面实例
                </button>
              </section>
            )}
            {editingDecoration
              && activeDecorationEditor
              && editingDecoration.slideId === activeSlide?.id && (
                <section
                  className="shape-properties-panel"
                  role="dialog"
                  aria-label="矩形属性"
                >
                  <header className="shape-properties-header">
                    <strong>矩形属性</strong>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setEditingDecoration(null)}
                    >
                      关闭
                    </button>
                  </header>
                  <p>双击文字编辑内容；双击矩形边缘或留白可调整属性。</p>
                  <label className="editor-shape-setting">
                    <span>宽度 · {Math.round(activeDecorationEditor.widthPercent)}%</span>
                    <input
                      type="range"
                      min="10"
                      max="200"
                      value={activeDecorationEditor.widthPercent}
                      aria-label="矩形宽度"
                      onChange={(event) => updateContentDecoration(
                        editingDecoration.blockId,
                        {
                          ...activeDecorationEditor,
                          widthPercent: Number(event.currentTarget.value),
                        },
                      )}
                    />
                  </label>
                  <label className="editor-shape-setting">
                    <span>高度 · {activeDecorationEditor.minHeightPercent === 0
                      ? '自动'
                      : `${Math.round(activeDecorationEditor.minHeightPercent)}%`}</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={activeDecorationEditor.minHeightPercent}
                      aria-label="矩形最小高度"
                      onChange={(event) => updateContentDecoration(
                        editingDecoration.blockId,
                        {
                          ...activeDecorationEditor,
                          minHeightPercent: Number(event.currentTarget.value),
                        },
                      )}
                    />
                  </label>
                  <label className="editor-shape-setting">
                    <span>文字边距 · {activeDecorationEditor.paddingEm.toFixed(1)}em</span>
                    <input
                      type="range"
                      min="0"
                      max="4"
                      step="0.1"
                      value={activeDecorationEditor.paddingEm}
                      aria-label="文字内边距"
                      onChange={(event) => updateContentDecoration(
                        editingDecoration.blockId,
                        {
                          ...activeDecorationEditor,
                          paddingEm: Number(event.currentTarget.value),
                        },
                      )}
                    />
                  </label>
                  <div className="editor-shape-setting">
                    <span>背景颜色</span>
                    <ThemeColorPicker
                      label="矩形背景"
                      color={activeDecorationEditor.customColor
                        ?? theme.colors[activeDecorationEditor.colorToken]}
                      opacity={activeDecorationEditor.opacity}
                      onChange={(customColor, opacity) => updateContentDecoration(
                        editingDecoration.blockId,
                        { ...activeDecorationEditor, customColor, opacity },
                      )}
                    />
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={!project || isSavingShapeComponent}
                    onClick={() => void saveCurrentDecorationAsComponent()}
                  >
                    {isSavingShapeComponent ? '保存中…' : '保存为形状组件并应用'}
                  </button>
                </section>
              )}
          </div>
        </section>}
      </div>

      <footer className={`statusbar${diagnostic || componentIssues.length || contentIssues.length || shapeGraphicIssues.length ? ' has-diagnostic' : ''}${activity === 'theme' || activity === 'components' ? ' statusbar-theme-editor' : ''}`}>
        <span className="status-indicator" />
        <span>{diagnostic || contentIssues[0] || componentIssues[0] || shapeGraphicIssues[0] || storageDiagnostic || (isDirty ? '有未保存的更改' : '解析正常')}</span>
        <span className="status-spacer" />
        <span>{activeSlide ? `布局：${activeSlide.layout}` : '等待内容'}</span>
      </footer>
      {showProjectHome && canManageProjects && (
        <ProjectHome
          isDialog
          isBusy={isProjectBusy}
          error={diagnostic}
          projectAccessAvailable={canManageProjects}
          onCreate={(name) => requestProjectAction(() => createAndInstallProject(name))}
          onOpen={performOpenProject}
          onClose={() => setShowProjectHome(false)}
        />
      )}
      {showUnsavedDialog && (
        <div className="project-dialog-backdrop">
          <section className="unsaved-dialog" role="dialog" aria-modal="true" aria-labelledby="unsaved-title">
            <h2 id="unsaved-title">当前项目有未保存的更改</h2>
            <p>切换项目之前，是否保存当前文档、主题或组件的更改？</p>
            {diagnostic && <p className="project-home-error" role="alert">{diagnostic}</p>}
            <div className="unsaved-dialog-actions">
              <button className="button button-secondary" type="button" onClick={() => {
                setPendingProjectAction(null)
                setShowUnsavedDialog(false)
              }}>取消</button>
              <button className="button button-secondary" type="button" onClick={confirmUnsavedDiscard}>不保存</button>
              <button className="button button-primary" type="button" disabled={isSaving} onClick={() => void confirmUnsavedSave()}>
                {isSaving ? '正在保存…' : '保存并继续'}
              </button>
            </div>
          </section>
        </div>
      )}
      {contentEditDraft && (
        <div className="project-dialog-backdrop">
          <section
            className="content-edit-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="content-edit-title"
          >
            <h2 id="content-edit-title">编辑预览文本</h2>
            <label>
              <span>纯文本内容</span>
              <textarea
                autoFocus
                value={contentEditDraft.value}
                onChange={(event) => setContentEditDraft((current) => current
                  ? { ...current, value: event.target.value }
                  : current)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    setContentEditDraft(null)
                  } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault()
                    applyContentEdit()
                  }
                }}
              />
            </label>
            {diagnostic && <p className="project-home-error" role="alert">{diagnostic}</p>}
            <p className="content-edit-hint">仅支持纯文本。Markdown 格式和复杂内容请在源码编辑器中修改。</p>
            <div className="unsaved-dialog-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setContentEditDraft(null)}
              >
                取消
              </button>
              <button className="button button-primary" type="button" onClick={applyContentEdit}>
                应用修改
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

export default App
