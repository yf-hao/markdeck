import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  ChevronUp,
  Copy,
  Edit2,
  Lock,
  Layers,
  Minus,
  MoreHorizontal,
  Plus,
  Redo2,
  Search,
  Square,
  Trash2,
  Unlock,
  Undo2,
  X,
} from 'lucide-react'
import type { Presentation, Slide } from '../../core/model'
import type { ProjectAsset, ProjectThemeEntry } from '../domain/project'
import type { ReusableComponent, ShapeComponent } from '../domain/reusableComponent'
import {
  copyThemeLayout,
  defaultTheme,
  themeBindingValues,
  type PresentationTheme,
  type ThemeElement,
  type ThemeLayout,
} from '../domain/theme'
import { alignElements, distributeElements } from '../domain/alignment'
import { availableFonts } from '../generated/fonts'
import { SlideView } from '../../renderer/SlideView'
import { AddElementMenu } from './AddElementMenu'
import { ThemeColorPicker } from './ThemeColorPicker'
import { ThemedSelect } from './ThemedSelect'
import { LockedElementsTool } from './LockedElementsTool'
import { formatNumericInput } from './formatNumericInput'

const backgroundFitOptions: {
  value: NonNullable<Extract<ThemeElement, { type: 'shape' }>['backgroundFit']>
  label: string
}[] = [
  { value: 'cover', label: '填满并裁切' },
  { value: 'contain', label: '完整显示' },
  { value: 'horizontal', label: '水平填充（保持比例）' },
  { value: 'vertical', label: '垂直填充（保持比例）' },
  { value: 'stretch', label: '拉伸填满（可能变形）' },
  { value: 'original', label: '原始尺寸' },
  { value: 'custom', label: '自定义缩放' },
]

type ThemeElementPatch =
  | Partial<Extract<ThemeElement, { type: 'shape' }>>
  | Partial<Extract<ThemeElement, { type: 'line' }>>
  | Partial<Extract<ThemeElement, { type: 'chapterProgress' }>>

function mergeThemeElement<T extends ThemeElement>(element: T, updates: Partial<T>): T {
  return { ...element, ...updates }
}

interface ThemeEditorProps {
  theme: PresentationTheme
  onChange: (theme: PresentationTheme) => void
  isDirty: boolean
  canSave: boolean
  assets: Record<string, string>
  components: ReusableComponent[]
  themes: ProjectThemeEntry[]
  activeThemePath?: string
  presentation: Presentation | null
  activeSlide?: Slide
  onUpload: (file: File) => Promise<ProjectAsset>
  onCreateTheme: (name: string) => Promise<void>
  onSelectTheme: (path: string) => Promise<void>
  onDuplicateTheme?: (path: string) => Promise<void>
  onDeleteTheme?: (path: string) => Promise<void>
  onRenameTheme?: (path: string, newName: string) => Promise<void>
}

const pageGroups: Array<{ type: ThemeLayout['pageType']; label: string }> = [
  { type: 'cover', label: '封面' },
  { type: 'toc', label: '目录' },
  { type: 'title', label: '标题页' },
  { type: 'content', label: '正文页' },
  { type: 'custom', label: '自定义页' },
]

const bindingLabels: Record<(typeof themeBindingValues)[number], string> = {
  literal: '固定文字',
  'presentation.title': '演示文稿 · 标题',
  'presentation.subtitle': '演示文稿 · 副标题',
  'presentation.author': '演示文稿 · 作者',
  'presentation.department': '演示文稿 · 院系',
  'slide.heading1': '当前页 · 一级标题',
  'slide.heading2': '当前页 · 二级标题',
  'slide.heading3': '当前页 · 三级标题',
  'slide.body': '当前页 · 正文',
  'toc.items': '目录 · 条目',
}

const bindingOptions = themeBindingValues.map((value) => ({
  value,
  label: bindingLabels[value],
}))

const colorFields = [
  ['background', '页面背景'],
  ['foreground', '正文文字'],
  ['accent', '强调色'],
  ['surface', '内容区域'],
  ['muted', '辅助文字'],
  ['border', '边框'],
  ['codeBackground', '代码背景'],
] as const

const fontFields = [
  ['headingFont', '标题字体'],
  ['bodyFont', '正文字体'],
] as const

// 使用从 public/fonts 目录动态生成的字体列表
// globalFonts: 用于设置全局字体（标题、正文）- 不包含"默认继承全局字体"
const globalFonts = availableFonts.filter(font => font.value !== '')
// commonFonts: 用于元素级字体选择 - 包含"默认继承全局字体"
const commonFonts = availableFonts

const themeSwatches = ['#b81d2e', '#2874e8', '#ed8b22', '#7656c8'] as const

function makePreview(
  layout: ThemeLayout,
  presentation: Presentation | null,
  activeSlide?: Slide,
): { slide: Slide; presentation: Presentation } {
  const defaultPresentation: Presentation = presentation ?? {
    metadata: {
      title: '面向对象程序设计（Java）',
      subtitle: '第一章：Java 与面向对象',
      author: '郝老师',
      department: '计算机科学系',
      theme: 'classroom',
      numberedHeadings: true,
    },
    slides: [],
    outline: [],
  }
  const existingSlide = (() => {
    switch (layout.pageType) {
      case 'cover':
        return presentation?.slides.find((slide) => slide.type === 'cover')
      case 'toc':
        return presentation?.slides.find((slide) => slide.type === 'toc')
      case 'title':
        return activeSlide?.type === 'title'
          ? activeSlide
          : presentation?.slides.find((slide) => slide.type === 'title')
      default:
        return activeSlide?.type === 'content'
          ? activeSlide
          : presentation?.slides.find((slide) => slide.type === 'content')
    }
  })()
  if (existingSlide) {
    return {
      slide: { ...existingSlide, layout: layout.id },
      presentation: defaultPresentation,
    }
  }
  return {
    slide: {
      id: 'layout-editor-preview',
      type: layout.pageType === 'cover'
        ? 'cover'
        : layout.pageType === 'toc'
          ? 'toc'
          : layout.pageType === 'title'
            ? 'title'
            : 'content',
      title: layout.pageType === 'title' ? '第二章：课程标题示例' : '正文标题示例',
      layout: layout.id,
      html: '<p>这里预览正文内容。演示时会显示当前页面绑定的内容。</p>',
    },
    presentation: defaultPresentation,
  }
}

export function ThemeEditor({
  theme,
  onChange,
  isDirty,
  canSave,
  assets,
  components,
  themes,
  activeThemePath,
  presentation,
  activeSlide,
  onUpload,
  onCreateTheme,
  onSelectTheme,
  onDuplicateTheme,
  onDeleteTheme,
  onRenameTheme,
}: ThemeEditorProps) {
  const [selectedLayoutId, setSelectedLayoutId] = useState(theme.layoutDefaults.cover)
  const [editingElementType, setEditingElementType] = useState<'shape' | 'line' | 'chapterProgress' | 'component'>('shape')
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    theme.layouts.cover.elements.find((element) => element.type === 'shape' && element.binding !== 'literal')?.id
      ?? theme.layouts.cover.elements[0]?.id
      ?? null,
  )
  const [inspectorMode, setInspectorMode] = useState<'element' | 'page' | 'global'>('element')
  const [newThemeName, setNewThemeName] = useState('')
  const [isCreatingTheme, setIsCreatingTheme] = useState(false)
  const [renamingThemePath, setRenamingThemePath] = useState<string | null>(null)
  const [renamingThemeNewName, setRenamingThemeNewName] = useState('')
  const [openThemeMenuPath, setOpenThemeMenuPath] = useState<string | null>(null)
  const [fontSizeInput, setFontSizeInput] = useState<string | null>(null)
  const [operationError, setOperationError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [showLayoutActions, setShowLayoutActions] = useState(false)
  const layoutActionsButtonRef = useRef<HTMLButtonElement>(null)
  const layoutActionsMenuRef = useRef<HTMLDivElement>(null)
  const [selectedElementIds, setSelectedElementIds] = useState<Set<string>>(new Set())
  const [showAlignmentToolbar, setShowAlignmentToolbar] = useState(false)
  const [collapsedPageGroups, setCollapsedPageGroups] = useState<Set<ThemeLayout['pageType']>>(() => new Set())
  const [historyStatus, setHistoryStatus] = useState({ canUndo: false, canRedo: false })
  const [copiedLayout, setCopiedLayout] = useState<ThemeLayout | null>(null)
  const themeForHistory = useRef(theme)
  const history = useRef<{ past: PresentationTheme[]; future: PresentationTheme[] }>({ past: [], future: [] })
  const historyTransaction = useRef<PresentationTheme | null>(null)
  const previousThemePath = useRef(activeThemePath)
  const pageTransition = theme.pageTransition ?? defaultTheme.pageTransition
  const layout = theme.layouts[selectedLayoutId] ?? Object.values(theme.layouts)[0] ?? defaultTheme.layouts.cover
  const selectedElement = layout.elements.find((element) => element.id === selectedElementId)
  const lockedElements = layout.elements.filter((element) => element.locked)
  const currentThemeSwatch = theme.layouts[theme.layoutDefaults.cover]?.elements
    .find((element): element is Extract<ThemeElement, { type: 'shape' }> => (
      element.type === 'shape' && element.binding === 'presentation.title'
    ))?.backgroundColor
    ?? theme.colors.accent
  const canDeleteLayout = layout.pageType === 'custom'
    || Object.values(theme.layouts).some((item) => item.pageType === layout.pageType && item.id !== layout.id)
  const preview = useMemo(
    () => makePreview(layout, presentation, activeSlide),
    [activeSlide, layout, presentation],
  )

  useEffect(() => {
    if (previousThemePath.current === activeThemePath) return
    previousThemePath.current = activeThemePath
    themeForHistory.current = theme
    history.current = { past: [], future: [] }
    historyTransaction.current = null
    setHistoryStatus({ canUndo: false, canRedo: false })
    setCopiedLayout(null)
    setSelectedLayoutId(theme.layoutDefaults.cover)
    setSelectedElementId(null)
    setSelectedElementIds(new Set())
    setInspectorMode('global')
  }, [activeThemePath, theme, theme.layoutDefaults.cover])

  useEffect(() => {
    themeForHistory.current = theme
  }, [theme])

  useEffect(() => {
    if (!openThemeMenuPath) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (!target.closest('.theme-menu-container')) {
        setOpenThemeMenuPath(null)
      }
    }
    document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [openThemeMenuPath])

  useEffect(() => {
    if (!showLayoutActions) return
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !layoutActionsMenuRef.current?.contains(event.target)) {
        setShowLayoutActions(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [showLayoutActions])

  const refreshHistoryStatus = useCallback(() => {
    setHistoryStatus({
      canUndo: history.current.past.length > 0,
      canRedo: history.current.future.length > 0,
    })
  }, [])

  const commitTheme = useCallback((nextTheme: PresentationTheme) => {
    if (JSON.stringify(themeForHistory.current) === JSON.stringify(nextTheme)) return
    if (historyTransaction.current) {
      history.current.future = []
    } else {
      history.current.past.push(themeForHistory.current)
      if (history.current.past.length > 50) history.current.past.shift()
      history.current.future = []
    }
    themeForHistory.current = nextTheme
    refreshHistoryStatus()
    onChange(nextTheme)
  }, [onChange, refreshHistoryStatus])

  const updateLayout = useCallback((updatedLayout: ThemeLayout) => {
    commitTheme({
      ...theme,
      layouts: { ...theme.layouts, [updatedLayout.id]: updatedLayout },
    })
  }, [commitTheme, theme])

  const beginThemeEdit = () => {
    historyTransaction.current ??= themeForHistory.current
  }

  const endThemeEdit = () => {
    const initialTheme = historyTransaction.current
    historyTransaction.current = null
    if (!initialTheme || JSON.stringify(initialTheme) === JSON.stringify(themeForHistory.current)) return
    history.current.past.push(initialTheme)
    if (history.current.past.length > 50) history.current.past.shift()
    refreshHistoryStatus()
  }

  const undoThemeChange = useCallback(() => {
    const previous = history.current.past.pop()
    if (!previous) return
    history.current.future.push(themeForHistory.current)
    themeForHistory.current = previous
    refreshHistoryStatus()
    onChange(previous)
  }, [onChange, refreshHistoryStatus])

  const redoThemeChange = useCallback(() => {
    const next = history.current.future.pop()
    if (!next) return
    history.current.past.push(themeForHistory.current)
    themeForHistory.current = next
    refreshHistoryStatus()
    onChange(next)
  }, [onChange, refreshHistoryStatus])

  const duplicateElement = useCallback((elementId: string) => {
    const element = layout.elements.find((el) => el.id === elementId)
    if (!element) return
    const newId = `${layout.id}-element-${crypto.randomUUID().slice(0, 8)}`
    const duplicate: ThemeElement = {
      ...element,
      id: newId,
      x: Math.min(100 - element.width, element.x + 2),
      y: Math.min(100 - element.height, element.y + 2),
    }
    updateLayout({ ...layout, elements: [...layout.elements, duplicate] })
    setSelectedElementId(newId)
    setInspectorMode('element')
  }, [layout, updateLayout])

  const handleSelectElements = useCallback((elementIds: Set<string>) => {
    setSelectedElementIds(elementIds)
    setInspectorMode(elementIds.size > 0 ? 'element' : 'global')
    if (elementIds.size > 1) {
      setShowAlignmentToolbar(true)
      // 也同时设置单选，以保持向后兼容
      setSelectedElementId(Array.from(elementIds)[0] ?? null)
    } else if (elementIds.size === 1) {
      setShowAlignmentToolbar(false)
      setSelectedElementId(Array.from(elementIds)[0] ?? null)
    } else {
      setShowAlignmentToolbar(false)
      setSelectedElementId(null)
    }
  }, [])

  const handleAlign = useCallback((alignment: 'left' | 'right' | 'top' | 'bottom' | 'center-h' | 'center-v') => {
    const selectedElements = Array.from(selectedElementIds)
      .map((id) => layout.elements.find((el) => el.id === id))
      .filter((el) => el !== undefined) as ThemeElement[]
    if (selectedElements.length < 2) return

    const alignmentResult = alignElements(selectedElements, alignment)
    const updatedElements = layout.elements.map((el) => {
      const result = alignmentResult.get(el.id)
      if (!result) return el
      return {
        ...el,
        x: result.x ?? el.x,
        y: result.y ?? el.y,
        width: result.width ?? el.width,
        height: result.height ?? el.height,
      }
    })
    updateLayout({ ...layout, elements: updatedElements })
  }, [layout, selectedElementIds, updateLayout])

  const handleDistribute = useCallback((distribution: 'horizontal' | 'vertical') => {
    const selectedElements = Array.from(selectedElementIds)
      .map((id) => layout.elements.find((el) => el.id === id))
      .filter((el) => el !== undefined) as ThemeElement[]
    if (selectedElements.length < 3) return

    const distributionResult = distributeElements(selectedElements, distribution)
    const updatedElements = layout.elements.map((el) => {
      const result = distributionResult.get(el.id)
      if (!result) return el
      return {
        ...el,
        x: result.x ?? el.x,
        y: result.y ?? el.y,
        width: result.width ?? el.width,
        height: result.height ?? el.height,
      }
    })
    updateLayout({ ...layout, elements: updatedElements })
  }, [layout, selectedElementIds, updateLayout])

  useEffect(() => {
    const handleHistoryShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const target = event.target
      if (target instanceof HTMLElement
        && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable="true"]'))) return
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redoThemeChange()
        else undoThemeChange()
      } else if (key === 'y' && event.ctrlKey) {
        event.preventDefault()
        redoThemeChange()
      }
    }
    document.addEventListener('keydown', handleHistoryShortcut)
    return () => document.removeEventListener('keydown', handleHistoryShortcut)
  }, [redoThemeChange, undoThemeChange])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (showLayoutActions) {
        event.preventDefault()
        event.stopPropagation()
        setShowLayoutActions(false)
        requestAnimationFrame(() => layoutActionsButtonRef.current?.focus())
        return
      }
      if (selectedElementId || selectedElementIds.size > 0) {
        event.preventDefault()
        setSelectedElementId(null)
        setSelectedElementIds(new Set())
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [selectedElementId, selectedElementIds, showLayoutActions])

  useEffect(() => {
    const handleCopy = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (event.key.toLowerCase() !== 'c') return
      if (!selectedElement || selectedElement.locked) return
      const target = event.target
      if (target instanceof HTMLElement
        && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable="true"]'))) return
      event.preventDefault()
      duplicateElement(selectedElement.id)
    }
    document.addEventListener('keydown', handleCopy)
    return () => document.removeEventListener('keydown', handleCopy)
  }, [selectedElement, duplicateElement])

  const setLayoutAsDefault = (item: ThemeLayout) => {
    if (item.pageType === 'custom') return
    commitTheme({
      ...theme,
      layoutDefaults: { ...theme.layoutDefaults, [item.pageType]: item.id },
    })
  }

  const selectLayout = (item: ThemeLayout) => {
    setSelectedLayoutId(item.id)
    setSelectedElementIds(new Set())
    setSelectedElementId(null)
    setInspectorMode('page')
    setShowAlignmentToolbar(false)
    setLayoutAsDefault(item)
  }

  const updateElement = (id: string, updates: ThemeElementPatch) => {
    console.log(`updateElement called for ${id}:`, updates)
    updateLayout({
      ...layout,
      elements: layout.elements.map((element) => element.id === id
        ? mergeThemeElement(element, updates)
        : element),
    })
  }

  const commitFontSizeInput = (value: string) => {
    if (!selectedElement || selectedElement.type !== 'shape') {
      setFontSizeInput(null)
      return
    }
    const trimmedValue = value.trim()
    if (selectedElement.binding === 'slide.body' && trimmedValue === '') {
      updateElement(selectedElement.id, { fontSize: null })
    } else if (trimmedValue !== '') {
      const fontSize = Number(trimmedValue)
      if (Number.isFinite(fontSize)) {
        updateElement(selectedElement.id, { fontSize: Math.max(8, Math.min(96, fontSize)) })
      }
    }
    setFontSizeInput(null)
  }

  const toggleElementLock = (elementId: string) => {
    const element = layout.elements.find((item) => item.id === elementId)
    if (!element) return
    const locked = !element.locked
    updateElement(elementId, { locked })
    if (locked) {
      const remainingSelection = new Set(selectedElementIds)
      remainingSelection.delete(elementId)
      setSelectedElementIds(remainingSelection)
      setShowAlignmentToolbar(remainingSelection.size > 1)
    }
  }

  const renderElementLockButton = (element: ThemeElement) => (
    <button
      type="button"
      className={`inspector-lock-button${element.locked ? ' is-locked' : ''}`}
      title={element.locked ? '解锁组件' : '锁定组件'}
      aria-label={element.locked ? '解锁组件' : '锁定组件'}
      aria-pressed={element.locked}
      onClick={() => toggleElementLock(element.id)}
    >
      {element.locked ? <Lock size={14} /> : <Unlock size={14} />}
    </button>
  )

  const deleteElements = useCallback((elementIds: Iterable<string>) => {
    const idsToDelete = new Set(elementIds)
    const elements = layout.elements.filter((element) => !idsToDelete.has(element.id))
    if (elements.length === layout.elements.length) return

    updateLayout({ ...layout, elements })
    const remainingIds = new Set(elements.map((element) => element.id))
    const remainingSelection = new Set(
      Array.from(selectedElementIds).filter((id) => remainingIds.has(id)),
    )
    setSelectedElementIds(remainingSelection)
    setSelectedElementId((currentId) => (
      currentId && remainingIds.has(currentId)
        ? currentId
        : remainingSelection.values().next().value ?? null
    ))
    setShowAlignmentToolbar(remainingSelection.size > 1)
  }, [layout, selectedElementIds, updateLayout])

  useEffect(() => {
    const handleDelete = (event: KeyboardEvent) => {
      if (event.defaultPrevented
        || (event.key !== 'Delete' && event.key !== 'Backspace')
        || event.metaKey
        || event.ctrlKey
        || event.altKey) return
      const target = event.target
      if (target instanceof HTMLElement
        && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable="true"]'))) return

      const unlockedElementIds = new Set(
        layout.elements.filter((element) => !element.locked).map((element) => element.id),
      )
      const selectedIds = Array.from(selectedElementIds).filter((id) => unlockedElementIds.has(id))
      const currentSelectedElementId = selectedElementId && unlockedElementIds.has(selectedElementId)
        ? selectedElementId
        : null
      const idsToDelete = selectedIds.length > 0
        ? selectedIds
        : currentSelectedElementId
          ? [currentSelectedElementId]
          : []
      if (idsToDelete.length === 0) return

      event.preventDefault()
      deleteElements(idsToDelete)
    }

    document.addEventListener('keydown', handleDelete)
    return () => document.removeEventListener('keydown', handleDelete)
  }, [deleteElements, layout, selectedElementId, selectedElementIds])

  const moveElements = (updates: Array<{ id: string; x: number; y: number }>) => {
    console.log('moveElements called with:', updates)
    const idSet = new Set(updates.map(u => u.id))
    const updateMap = new Map(updates.map(u => [u.id, { x: u.x, y: u.y }]))
    
    updateLayout({
      ...layout,
      elements: layout.elements.map((element) => {
        if (idSet.has(element.id)) {
          const update = updateMap.get(element.id)
          return { ...element, x: update!.x, y: update!.y }
        }
        return element
      }),
    })
  }

  const moveElementToFront = (id: string) => {
    // 设置为元素总数（确保在最前面）
    updateElement(id, { zIndex: layout.elements.length })
  }

  const moveElementToBack = (id: string) => {
    // 设置为 0（确保在最后面但仍可见）
    updateElement(id, { zIndex: 0 })
  }

  const moveElementUp = (id: string) => {
    const element = layout.elements.find(el => el.id === id)
    if (element) {
      const nextZIndex = Math.min((element.zIndex ?? 0) + 1, layout.elements.length)
      updateElement(id, { zIndex: nextZIndex })
    }
  }

  const moveElementDown = (id: string) => {
    const element = layout.elements.find(el => el.id === id)
    if (element) {
      const nextZIndex = Math.max((element.zIndex ?? 0) - 1, 0)
      updateElement(id, { zIndex: nextZIndex })
    }
  }

  const imageRangeHistoryProps = {
    onPointerDown: beginThemeEdit,
    onPointerUp: endThemeEdit,
    onPointerCancel: endThemeEdit,
    onKeyDown: beginThemeEdit,
    onKeyUp: endThemeEdit,
    onBlur: endThemeEdit,
  }

  const createLayout = (pageType: ThemeLayout['pageType']) => {
    const siblings = Object.values(theme.layouts).filter((item) => item.pageType === pageType)
    let index = siblings.length + 1
    while (theme.layouts[`${pageType}-${index}`]) index += 1
    const id = `${pageType}-${index}`
    const source = siblings.at(-1) ?? theme.layouts[pageType] ?? layout
    const nextLayout: ThemeLayout = {
      ...source,
      id,
      name: `${pageGroups.find((group) => group.type === pageType)?.label ?? '布局'} ${siblings.length + 1}`,
      elements: source.elements.map((element, index) => ({
        ...element,
        id: `${id}-element-${index + 1}`,
      })),
    }
    if (pageType !== 'custom') {
      commitTheme({
        ...theme,
        layouts: { ...theme.layouts, [id]: nextLayout },
        layoutDefaults: { ...theme.layoutDefaults, [pageType]: id },
      })
    } else {
      commitTheme({ ...theme, layouts: { ...theme.layouts, [id]: nextLayout } })
    }
    setSelectedLayoutId(id)
    setSelectedElementIds(new Set())
    setShowAlignmentToolbar(false)
    setSelectedElementId(null)
    setInspectorMode('page')
  }

  const duplicateLayout = () => {
    let index = Object.values(theme.layouts).filter((item) => item.pageType === layout.pageType).length + 1
    while (theme.layouts[`${layout.pageType}-${index}`]) index += 1
    const id = `${layout.pageType}-${index}`
    const duplicate = copyThemeLayout(layout, id, `${layout.name} 副本`)
    commitTheme({ ...theme, layouts: { ...theme.layouts, [id]: duplicate } })
    setSelectedLayoutId(id)
    setSelectedElementIds(new Set())
    setShowAlignmentToolbar(false)
    setSelectedElementId(null)
    setInspectorMode('page')
  }

  const copyLayoutToClipboard = () => {
    setCopiedLayout(copyThemeLayout(layout, layout.id, layout.name))
  }

  const pasteLayoutAsCurrentType = () => {
    if (!copiedLayout) return
    const pageType = layout.pageType
    const siblings = Object.values(theme.layouts).filter((item) => item.pageType === pageType)
    let index = siblings.length + 1
    while (theme.layouts[`${pageType}-${index}`]) index += 1
    const id = `${pageType}-${index}`
    const name = `${pageGroups.find((group) => group.type === pageType)?.label ?? '布局'} ${index}`
    const pastedLayout = copyThemeLayout(copiedLayout, id, name, pageType)
    const layoutDefaults = pageType === 'custom'
      ? theme.layoutDefaults
      : { ...theme.layoutDefaults, [pageType]: id }
    commitTheme({
      ...theme,
      layouts: { ...theme.layouts, [id]: pastedLayout },
      layoutDefaults,
    })
    setSelectedLayoutId(id)
    setSelectedElementIds(new Set())
    setShowAlignmentToolbar(false)
    setSelectedElementId(null)
    setInspectorMode('page')
  }

  const deleteLayout = () => {
    if (!canDeleteLayout) return
    const sibling = Object.values(theme.layouts).find(
      (item) => item.pageType === layout.pageType && item.id !== layout.id,
    )
    const layouts = { ...theme.layouts }
    delete layouts[layout.id]
    const layoutDefaults = layout.pageType !== 'custom'
      && theme.layoutDefaults[layout.pageType] === layout.id
      && sibling
      ? { ...theme.layoutDefaults, [layout.pageType]: sibling.id }
      : theme.layoutDefaults
    commitTheme({ ...theme, layouts, layoutDefaults })
    const nextLayout = sibling ?? Object.values(layouts)[0]
    if (nextLayout) {
      setSelectedLayoutId(nextLayout.id)
      setSelectedElementIds(new Set())
      setShowAlignmentToolbar(false)
      setSelectedElementId(null)
      setInspectorMode('page')
    }
  }

  const selectElement = (id: string) => {
    setSelectedElementId(id)
    setSelectedElementIds(new Set([id]))
    setInspectorMode('element')
    setShowAlignmentToolbar(false)
  }

  const addRectangle = () => {
    const id = `${layout.id}-element-${crypto.randomUUID().slice(0, 8)}`
    const element: ThemeElement = {
      id,
      name: `矩形 ${layout.elements.length + 1}`,
      x: 10,
      y: 30,
      width: 40,
      height: 18,
      type: 'shape',
      locked: false,
      binding: 'literal',
      text: '双击编辑文字',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      borderColor: '#000000',
      borderOpacity: 0,
      color: '#000000',
      fontSize: 28,
      align: 'left',
      fontWeight: 'normal',
      componentIds: [],
      decorationComponentIds: [],
      zIndex: 0,
    }
    updateLayout({ ...layout, elements: [...layout.elements, element] })
    selectElement(id)
  }

  const addChapterProgress = () => {
    const id = `${layout.id}-element-${crypto.randomUUID().slice(0, 8)}`
    const element: ThemeElement = {
      id,
      name: `章节进度条 ${layout.elements.length + 1}`,
      x: 7,
      y: 92,
      width: 86,
      height: 2,
      type: 'chapterProgress',
      locked: false,
      completedColor: '#b81d2e',
      completedOpacity: 100,
      remainingColor: '#a0a0a0',
      remainingOpacity: 100,
      showSeparators: true,
      separatorColor: '#ffffff',
      separatorOpacity: 100,
      separatorWidth: 4,
      zIndex: 0,
    }
    updateLayout({ ...layout, elements: [...layout.elements, element] })
    selectElement(id)
  }

  const addLine = () => {
    const id = `${layout.id}-element-${crypto.randomUUID().slice(0, 8)}`
    const element: ThemeElement = {
      id,
      name: `线段 ${layout.elements.length + 1}`,
      x: 10,
      y: 50,
      width: 80,
      height: 0,
      type: 'line',
      locked: false,
      lineDirection: 'horizontal',
      lineReversed: false,
      borderColor: '#000000',
      zIndex: 0,
    } as ThemeElement
    updateLayout({ ...layout, elements: [...layout.elements, element] })
    selectElement(id)
  }

  const addComponent = (component: ReusableComponent) => {
    const bodyElement = layout.elements.find(
      (element): element is Extract<ThemeElement, { type: 'shape' }> => (
        element.type === 'shape' && element.binding === 'slide.body'
      ),
    )
    if (!bodyElement && layout.elements.length >= 50) {
      setOperationError('每个布局最多包含 50 个组件，无法再添加正文区域。')
      return
    }
    if (bodyElement) {
      const componentIds = (bodyElement.componentIds ?? [])
        .filter((id) => components.find((item) => item.id === id)?.type !== component.type)
      if (!componentIds.includes(component.id) && componentIds.length >= 20) {
        setOperationError('正文区域最多引用 20 个可复用组件。')
        return
      }
      setOperationError('')
      updateElement(bodyElement.id, { componentIds: [...componentIds, component.id] })
      selectElement(bodyElement.id)
    } else {
      setOperationError('')
      const id = `${layout.id}-element-${crypto.randomUUID().slice(0, 8)}`
      const element: ThemeElement = {
        id,
        name: '正文内容',
        x: 7,
        y: 25,
        width: 86,
        height: 68,
        type: 'shape',
        locked: false,
        binding: 'slide.body',
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: theme.colors.foreground,
        colorOpacity: 0,
        fontSize: 21,
        align: 'left',
        fontWeight: 'normal',
        componentIds: [component.id],
        decorationComponentIds: [],
        zIndex: 0,
      }
      updateLayout({ ...layout, elements: [...layout.elements, element] })
      selectElement(id)
    }
    setEditingElementType('component')
  }

  const addComponentDecoration = (component: ShapeComponent) => {
    if (layout.elements.length >= 50) {
      setOperationError('每个布局最多包含 50 个组件，无法再添加独立装饰。')
      return
    }
    const id = `${layout.id}-element-${crypto.randomUUID().slice(0, 8)}`
    const element: ThemeElement = {
      id,
      name: `${component.name.slice(0, 56)} 装饰`,
      x: 10,
      y: 10,
      width: 25,
      height: 25,
      type: 'shape',
      locked: false,
      binding: 'literal',
      text: '',
      backgroundColor: '#ffffff',
      backgroundOpacity: 0,
      borderColor: '#ffffff',
      borderOpacity: 0,
      color: theme.colors.foreground,
      fontSize: 18,
      align: 'center',
      fontWeight: 'normal',
      componentIds: [],
      decorationComponentIds: [component.id],
      zIndex: Math.max(0, ...layout.elements.map((element) => element.zIndex)) + 1,
    }
    setOperationError('')
    updateLayout({ ...layout, elements: [...layout.elements, element] })
    selectElement(id)
    setEditingElementType('shape')
  }

  const createTheme = async () => {
    const name = newThemeName.trim()
    if (!name) {
      setOperationError('请输入新主题名称。')
      return
    }
    setOperationError('')
    try {
      await onCreateTheme(name)
      setNewThemeName('')
      setIsCreatingTheme(false)
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : '无法创建主题。')
    }
  }

  const changeTheme = async (path: string) => {
    setOperationError('')
    try {
      await onSelectTheme(path)
      setSelectedLayoutId('cover')
      setSelectedElementId(null)
      setSelectedElementIds(new Set())
      setInspectorMode('global')
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : '无法切换主题。')
    }
  }

  const uploadBackground = async (file?: File) => {
    if (selectedElement?.type !== 'shape' || !file) return
    setUploading(true)
    setOperationError('')
    try {
      const asset = await onUpload(file)
      updateElement(selectedElement.id, {
        backgroundImage: asset.path,
        backgroundOpacity: 0,
        colorOpacity: 0,
        borderOpacity: 0,
      })
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : '无法上传图片。')
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="theme-workbench" aria-label="主题与布局编辑器">
      <aside className="theme-workbench-sidebar">
        <button
          type="button"
          className="button button-primary new-theme-trigger"
          disabled={!canSave || isDirty || isCreatingTheme}
          onClick={() => setIsCreatingTheme(true)}
        >
          <Plus size={15} /> 新建主题
        </button>
        {isCreatingTheme && (
          <div className="new-theme-row">
            <input
              value={newThemeName}
              maxLength={64}
              placeholder="新主题名称"
              aria-label="新主题名称"
              onChange={(event) => setNewThemeName(event.target.value)}
            />
            <button type="button" className="button button-primary" onClick={() => void createTheme()}>
              创建
            </button>
            <button type="button" className="icon-button" title="取消新建主题" aria-label="取消新建主题" onClick={() => {
              setNewThemeName('')
              setIsCreatingTheme(false)
            }}>
              <X size={14} />
            </button>
          </div>
        )}
        {isDirty && <p className="theme-sidebar-hint">保存当前项目的未保存更改后才能切换或新建。</p>}

        <section className="theme-list-section" aria-label="主题列表">
          <div className="theme-list-heading">
            <strong>主题列表</strong>
          </div>
          <div className="theme-list">
            {(themes.length ? themes : [{ path: '', name: theme.name }]).map((entry, index) => {
              const isActive = activeThemePath ? entry.path === activeThemePath : !entry.path
              const isMenuOpen = openThemeMenuPath === entry.path
              return (
                <div key={entry.path || entry.name} className="theme-list-item-container">
                  <button
                    type="button"
                    className={`theme-list-item${isActive ? ' selected' : ''}`}
                    disabled={!entry.path || !canSave || isDirty}
                    onClick={() => void changeTheme(entry.path)}
                  >
                    <span
                      className="theme-color-swatch"
                      style={{ backgroundColor: isActive ? currentThemeSwatch : themeSwatches[index % themeSwatches.length] }}
                    />
                    <span>{entry.name}</span>
                    {isActive && <span className="theme-list-active" aria-label="当前主题" />}
                  </button>
                  {entry.path && (
                    <div className="theme-menu-container">
                      <button
                        type="button"
                        className="icon-button"
                        title="主题操作"
                        aria-label="主题操作"
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        disabled={!canSave || isDirty}
                        onClick={() => setOpenThemeMenuPath(isMenuOpen ? null : entry.path)}
                      >
                        <MoreHorizontal size={16} />
                      </button>
                      {isMenuOpen && (
                        <div className="theme-menu" role="menu">
                          <button
                            type="button"
                            className="theme-menu-item"
                            role="menuitem"
                            onClick={() => {
                              setOpenThemeMenuPath(null)
                              setRenamingThemePath(entry.path)
                              setRenamingThemeNewName(entry.name)
                            }}
                          >
                            <Edit2 size={14} />
                            <span>重命名</span>
                          </button>
                          <button
                            type="button"
                            className="theme-menu-item"
                            role="menuitem"
                            onClick={async () => {
                              setOpenThemeMenuPath(null)
                              try {
                                await onDuplicateTheme?.(entry.path)
                              } catch (error) {
                                alert(`复制主题失败：${error instanceof Error ? error.message : String(error)}`)
                              }
                            }}
                          >
                            <Copy size={14} />
                            <span>复制</span>
                          </button>
                          <button
                            type="button"
                            className="theme-menu-item theme-menu-item-danger"
                            role="menuitem"
                            disabled={isActive}
                            onClick={async () => {
                              setOpenThemeMenuPath(null)
                              if (!confirm(`确定要删除主题"${entry.name}"吗？`)) return
                              try {
                                await onDeleteTheme?.(entry.path)
                              } catch (error) {
                                alert(`删除主题失败：${error instanceof Error ? error.message : String(error)}`)
                              }
                            }}
                          >
                            <Trash2 size={14} />
                            <span>删除</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {renamingThemePath && (
          <div className="modal-overlay" onClick={() => setRenamingThemePath(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h2>重命名主题</h2>
              <input
                type="text"
                value={renamingThemeNewName}
                onChange={(e) => setRenamingThemeNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setRenamingThemePath(null)
                    void (async () => {
                      try {
                        await onRenameTheme?.(renamingThemePath, renamingThemeNewName)
                      } catch (error) {
                        alert(`重命名主题失败：${error instanceof Error ? error.message : String(error)}`)
                      }
                    })()
                  } else if (e.key === 'Escape') {
                    setRenamingThemePath(null)
                  }
                }}
                autoFocus
                placeholder="输入新的主题名称"
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setRenamingThemePath(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => {
                    setRenamingThemePath(null)
                    void (async () => {
                      try {
                        await onRenameTheme?.(renamingThemePath!, renamingThemeNewName)
                      } catch (error) {
                        alert(`重命名主题失败：${error instanceof Error ? error.message : String(error)}`)
                      }
                    })()
                  }}
                >
                  确定
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="layout-list-heading">
          <strong>页面布局</strong>
          <div className="layout-more" ref={layoutActionsMenuRef}>
            <button ref={layoutActionsButtonRef} type="button" className="icon-button" title="布局操作" aria-label="布局操作" aria-haspopup="menu" aria-expanded={showLayoutActions} onClick={() => setShowLayoutActions((shown) => !shown)}>
              <MoreHorizontal size={16} />
            </button>
            {showLayoutActions && (
              <div className="layout-more-menu">
                <button type="button" onClick={() => {
                  duplicateLayout()
                  setShowLayoutActions(false)
                }}>
                  <Copy size={14} /> 复制为同类型布局
                </button>
                <button type="button" onClick={() => {
                  copyLayoutToClipboard()
                  setShowLayoutActions(false)
                }}>
                  <Copy size={14} /> 复制布局到剪贴板
                </button>
                <button
                  type="button"
                  disabled={!copiedLayout}
                  title={copiedLayout ? `粘贴为${pageGroups.find((group) => group.type === layout.pageType)?.label ?? '当前类型'}新布局` : '先复制一个布局'}
                  onClick={() => {
                    pasteLayoutAsCurrentType()
                    setShowLayoutActions(false)
                  }}
                >
                  <Copy size={14} /> 粘贴为当前类型布局
                </button>
                <button type="button" className="danger" disabled={!canDeleteLayout} onClick={() => {
                  deleteLayout()
                  setShowLayoutActions(false)
                }}>
                  <Trash2 size={14} /> 删除布局
                </button>
              </div>
            )}
          </div>
        </div>
        <nav className="layout-groups" aria-label="页面布局分类">
          {pageGroups.map((group) => {
            const layouts = Object.values(theme.layouts).filter((item) => item.pageType === group.type)
            const collapsed = collapsedPageGroups.has(group.type)
            return (
              <section key={group.type} className="layout-group">
                <div className="layout-group-heading">
                  <button
                    type="button"
                    className="layout-group-toggle"
                    aria-expanded={!collapsed}
                    onClick={() => setCollapsedPageGroups((current) => {
                      const next = new Set(current)
                      if (next.has(group.type)) next.delete(group.type)
                      else next.add(group.type)
                      return next
                    })}
                  >
                    {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    <strong>{group.label}</strong>
                  </button>
                  <button type="button" className="icon-button" title={`新建${group.label}布局`} onClick={() => createLayout(group.type)}>
                    <Plus size={14} />
                  </button>
                </div>
                {!collapsed && layouts.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`layout-list-item${item.id === layout.id ? ' selected' : ''}`}
                    onClick={() => selectLayout(item)}
                  >
                    <span className="layout-thumb" aria-hidden="true"><i /><i /><i /></span>
                    <span>{item.name}</span>
                    {item.pageType !== 'custom' && theme.layoutDefaults[item.pageType] === item.id && (
                      <small className="layout-default-badge">默认</small>
                    )}
                  </button>
                ))}
              </section>
            )
          })}
        </nav>
      </aside>

      <div className="theme-layout-editor">
        <div className="layout-canvas-toolbar">
          <div className="layout-toolbar-actions">
            <AddElementMenu
              ariaLabel="添加主题元素"
              icon={editingElementType === 'line'
                ? <Minus size={14} />
                : editingElementType === 'component'
                  ? <Layers size={14} />
                  : editingElementType === 'chapterProgress'
                    ? <Activity size={14} />
                    : <Square size={14} />}
            >
              {(closeMenu) => (
                <>
                  <button type="button" role="menuitem" onClick={() => {
                    setEditingElementType('shape')
                    addRectangle()
                    closeMenu()
                  }}>
                    <Square size={14} /> 矩形
                  </button>
                  <button type="button" role="menuitem" onClick={() => {
                    setEditingElementType('line')
                    addLine()
                    closeMenu()
                  }}>
                    <Minus size={14} /> 线段
                  </button>
                  <button type="button" role="menuitem" onClick={() => {
                    setEditingElementType('chapterProgress')
                    addChapterProgress()
                    closeMenu()
                  }}>
                    <Activity size={14} /> 章节进度条
                  </button>
                  <div className="layout-menu-section-label">组件</div>
                  {components.length > 0 ? components.map((component) => (
                    <div className="layout-menu-component-actions" key={component.id}>
                      <button
                        type="button"
                        role="menuitem"
                        title={`将“${component.name}”应用到此布局的正文区域`}
                        onClick={() => {
                          addComponent(component)
                          closeMenu()
                        }}
                      >
                        <Layers size={14} />
                        <span>
                          {component.type === 'list'
                            ? '列表'
                            : component.type === 'table' ? '表格' : '形状组合'} · {component.name}
                        </span>
                      </button>
                      {component.type === 'shape' && (
                        <button
                          type="button"
                          role="menuitem"
                          className="layout-menu-component-decoration"
                          title={`将“${component.name}”作为独立外部装饰添加`}
                          onClick={() => {
                            addComponentDecoration(component)
                            closeMenu()
                          }}
                        >
                          <Square size={14} /> 作为外部装饰
                        </button>
                      )}
                    </div>
                  )) : (
                    <span className="layout-menu-empty">暂无可用组件</span>
                  )}
                </>
              )}
            </AddElementMenu>
            <button type="button" className="icon-button" title="撤销 (Cmd/Ctrl+Z)" aria-label="撤销" disabled={!historyStatus.canUndo} onClick={undoThemeChange}>
              <Undo2 size={15} />
            </button>
            <button type="button" className="icon-button" title="重做 (Cmd/Ctrl+Shift+Z)" aria-label="重做" disabled={!historyStatus.canRedo} onClick={redoThemeChange}>
              <Redo2 size={15} />
            </button>
          </div>
          <div className="layout-toolbar-right">
            <div className="layout-zoom-display"><Search size={13} /><span>100%</span><ChevronDown size={12} /></div>
          </div>
        </div>
        <div 
          className="layout-canvas-stage"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedElementId(null)
              setSelectedElementIds(new Set())
              setInspectorMode('global')
            }
          }}
        >
          <div className="theme-preview-tool-rail" aria-label="预览工具">
            <LockedElementsTool
              elements={lockedElements}
              onSelect={(id) => {
                setSelectedElementId(id)
                setSelectedElementIds(new Set())
                setInspectorMode('element')
                setShowAlignmentToolbar(false)
              }}
              onUnlock={toggleElementLock}
            />
          </div>
          <SlideView
            slide={preview.slide}
            presentation={preview.presentation}
            theme={{ ...theme, layouts: { ...theme.layouts, [layout.id]: layout } }}
            assets={assets}
            components={components}
            interactive
            selectedElementIds={selectedElementIds}
            onSelectElements={handleSelectElements}
            onSelectElement={(id) => {
              if (!id) return
              const element = layout.elements.find((item) => item.id === id)
              if (element?.locked) {
                setSelectedElementId(id)
                setSelectedElementIds(new Set())
                setInspectorMode('element')
                setShowAlignmentToolbar(false)
              } else {
                handleSelectElements(new Set([id]))
              }
            }}
            onMoveElement={(id, x, y) => updateElement(id, { x, y })}
            onMoveElements={moveElements}
            onResizeElement={(id, updates) => updateElement(id, updates)}
            onDuplicateElement={duplicateElement}
            onInteractionStart={beginThemeEdit}
            onInteractionEnd={endThemeEdit}
          />
          {showAlignmentToolbar && selectedElementIds.size > 1 && (
            <div className="alignment-toolbar">
              <div className="alignment-group">
                <span>对齐：</span>
                <button onClick={() => handleAlign('left')} title="左对齐">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="2" y1="2" x2="2" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="6" y1="4" x2="14" y2="4" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="6" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="6" y1="12" x2="14" y2="12" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
                <button onClick={() => handleAlign('center-h')} title="水平居中">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="3" y1="4" x2="13" y2="4" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="3" y1="8" x2="13" y2="8" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="3" y1="12" x2="13" y2="12" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
                <button onClick={() => handleAlign('right')} title="右对齐">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="14" y1="2" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="2" y1="4" x2="10" y2="4" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="2" y1="8" x2="10" y2="8" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="2" y1="12" x2="10" y2="12" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
              </div>
              <div className="alignment-group">
                <button onClick={() => handleAlign('top')} title="顶对齐">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="2" y1="2" x2="14" y2="2" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="4" y1="6" x2="4" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="8" y1="6" x2="8" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="12" y1="6" x2="12" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
                <button onClick={() => handleAlign('center-v')} title="垂直居中">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="4" y1="3" x2="4" y2="13" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="8" y1="3" x2="8" y2="13" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="12" y1="3" x2="12" y2="13" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
                <button onClick={() => handleAlign('bottom')} title="底对齐">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="2" y1="14" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="4" y1="2" x2="4" y2="10" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="8" y1="2" x2="8" y2="10" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="12" y1="2" x2="12" y2="10" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
              </div>
              {selectedElementIds.size > 2 && (
              <div className="alignment-group">
                <span>分布：</span>
                <button onClick={() => handleDistribute('horizontal')} title="水平等间距">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="2" y1="2" x2="2" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="14" y1="2" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
                <button onClick={() => handleDistribute('vertical')} title="竖直等间距">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="2" y1="2" x2="14" y2="2" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" strokeWidth="1.5"/>
                    <line x1="2" y1="14" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5"/>
                  </svg>
                </button>
              </div>
              )}
            </div>
          )}
        </div>
        <div className="layout-canvas-footer">
          <div><span className="canvas-ratio">16:9 <ChevronDown size={12} /></span><span className="canvas-tip">ⓘ　拖动组件调整位置与大小 • 空白处或锁定组件上按住左键拖动框选 • Shift+框选追加 • Cmd+拖拽或Ctrl+C复制</span></div>
          <span>{layout.elements.length} 个组件</span>
        </div>
      </div>

      <aside className="layout-inspector" aria-label="页面与组件属性">
        {inspectorMode === 'page' && !selectedElement ? (
          <>
            <div className="inspector-header">
              <h3>页面属性</h3>
            </div>
            <div className="inspector-empty">
              <div className="global-properties-panel">
                <label className="theme-field">
                  <span>页面名称</span>
                  <input
                    type="text"
                    aria-label="页面名称"
                    maxLength={64}
                    value={layout.name}
                    onChange={(event) => updateLayout({ ...layout, name: event.currentTarget.value })}
                  />
                </label>
                <div className="theme-field">
                  <span>页面类型</span>
                  <span>{pageGroups.find((group) => group.type === layout.pageType)?.label ?? '自定义页'}</span>
                </div>
                <div className="theme-field">
                  <span>组件数量</span>
                  <span>{layout.elements.length}</span>
                </div>
              </div>
            </div>
          </>
        ) : selectedElement ? (
          <>
            <div className="inspector-header">
              <h3>
                {selectedElement.type === 'line'
                  ? '线段属性'
                  : selectedElement.type === 'chapterProgress'
                    ? '章节进度条属性'
                    : selectedElement.binding === 'slide.body' && selectedElement.componentIds.length > 0
                    ? '正文组件属性'
                    : '矩形属性'}
              </h3>
              <div className="inspector-actions">
                <button
                  type="button"
                  className="icon-button"
                  title="关闭组件属性"
                  aria-label="关闭组件属性"
                  onClick={() => {
                    setSelectedElementId(null)
                    setSelectedElementIds(new Set())
                    setInspectorMode('global')
                  }}
                ><X size={15} /></button>
              </div>
            </div>
            {selectedElement.type === 'line' ? (
              <>
                <div className="inspector-element-summary">
                  <span className="theme-color-swatch" style={{ backgroundColor: selectedElement.borderColor }} />
                  <input
                    aria-label="线段名称"
                    value={selectedElement.name}
                    onChange={(event) => updateElement(selectedElement.id, { name: event.target.value })}
                  />
                  {renderElementLockButton(selectedElement)}
                </div>
                <div className="inspector-section-title">位置与尺寸</div>
                <div className="inspector-number-grid inspector-geometry-grid">
                  {([
                    ['x', 'X', 0, 99],
                    ['y', 'Y', 0, 99],
                    ['width', '宽', selectedElement.lineDirection === 'vertical' ? 0 : 0.1, 100],
                  ] as const).map(([key, label, min, suggestedMax]) => {
                    const max = key === 'x'
                      ? 100 - selectedElement.width
                      : key === 'y'
                        ? 100 - selectedElement.height
                        : key === 'width'
                          ? 100 - selectedElement.x
                          : suggestedMax
                    return (
                      <label className="inspector-field inspector-geometry-field" key={key}>
                        <span>{label}</span>
                        <span className="geometry-input">
                          <input
                            type="number"
                            min={min}
                            max={max}
                            step="0.1"
                            value={formatNumericInput(selectedElement[key])}
                            onChange={(event) => {
                              const value = Number(event.target.value)
                              if (Number.isFinite(value)) updateElement(selectedElement.id, { [key]: Math.max(min, Math.min(max, value)) })
                            }}
                          />
                          <span>%</span>
                        </span>
                      </label>
                    )
                  })}</div>
                <div className="inspector-field">
                  <span>线条颜色</span>
                  <ThemeColorPicker
                    label="线条"
                    color={selectedElement.borderColor}
                    opacity={selectedElement.borderOpacity ?? 100}
                    onChange={(color, opacity) => updateElement(selectedElement.id, { borderColor: color, borderOpacity: opacity })}
                  />
                </div>
                <label className="inspector-field">
                  <span>线条粗细</span>
                  <input
                    type="number"
                    min="0.1"
                    max="10"
                    step="0.1"
                    value={formatNumericInput(selectedElement.borderWidth ?? 1)}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      if (Number.isFinite(value)) {
                        updateElement(selectedElement.id, { borderWidth: Math.max(0.1, Math.min(10, value)) })
                      }
                    }}
                  />
                </label>
              </>
            ) : selectedElement.type === 'chapterProgress' ? (
              <>
                <div className="inspector-element-summary">
                  <span className="theme-color-swatch" style={{ backgroundColor: selectedElement.completedColor }} />
                  <input
                    aria-label="章节进度条名称"
                    value={selectedElement.name}
                    onChange={(event) => updateElement(selectedElement.id, { name: event.target.value })}
                  />
                  {renderElementLockButton(selectedElement)}
                </div>
                <div className="inspector-section-title">位置与尺寸</div>
                <div className="inspector-number-grid inspector-geometry-grid">
                  {([
                    ['x', 'X', 0, 99],
                    ['y', 'Y', 0, 99],
                    ['width', '宽', 1, 100],
                    ['height', '高', 0.1, 100],
                  ] as const).map(([key, label, min]) => {
                    const max = key === 'x'
                      ? 100 - selectedElement.width
                      : key === 'y'
                        ? 100 - selectedElement.height
                        : key === 'width'
                          ? 100 - selectedElement.x
                          : 100 - selectedElement.y
                    return (
                      <label className="inspector-field inspector-geometry-field" key={key}>
                        <span>{label}</span>
                        <span className="geometry-input">
                          <input
                            type="number"
                            min={min}
                            max={max}
                            step="0.1"
                            value={formatNumericInput(selectedElement[key])}
                            onChange={(event) => {
                              const value = Number(event.target.value)
                              if (Number.isFinite(value)) {
                                updateElement(selectedElement.id, { [key]: Math.max(min, Math.min(max, value)) })
                              }
                            }}
                          />
                          <span>%</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                <div className="inspector-section-title">进度样式</div>
                <div className="inspector-field">
                  <span>已完成颜色</span>
                  <ThemeColorPicker
                    label="已完成"
                    color={selectedElement.completedColor}
                    opacity={selectedElement.completedOpacity}
                    onChange={(completedColor, completedOpacity) => updateElement(selectedElement.id, { completedColor, completedOpacity })}
                  />
                </div>
                <div className="inspector-field">
                  <span>未完成颜色</span>
                  <ThemeColorPicker
                    label="未完成"
                    color={selectedElement.remainingColor}
                    opacity={selectedElement.remainingOpacity}
                    onChange={(remainingColor, remainingOpacity) => updateElement(selectedElement.id, { remainingColor, remainingOpacity })}
                  />
                </div>
                <label className="inspector-field" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>显示段间隔断</span>
                  <input
                    type="checkbox"
                    checked={selectedElement.showSeparators}
                    style={{ width: 'auto', minHeight: 0, accentColor: 'var(--accent)' }}
                    onChange={(event) => updateElement(selectedElement.id, { showSeparators: event.target.checked })}
                  />
                </label>
                {selectedElement.showSeparators && (
                  <>
                    <div className="inspector-field">
                      <span>隔断颜色</span>
                      <ThemeColorPicker
                        label="隔断"
                        color={selectedElement.separatorColor}
                        opacity={selectedElement.separatorOpacity}
                        onChange={(separatorColor, separatorOpacity) => updateElement(selectedElement.id, { separatorColor, separatorOpacity })}
                      />
                    </div>
                    <label className="inspector-field">
                      <span>隔断宽度（像素）</span>
                      <input
                        type="number"
                        min="0"
                        max="24"
                        step="1"
                        value={selectedElement.separatorWidth}
                        onChange={(event) => {
                          const value = Number(event.target.value)
                          if (Number.isFinite(value)) {
                            updateElement(selectedElement.id, { separatorWidth: Math.max(0, Math.min(24, value)) })
                          }
                        }}
                      />
                    </label>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="inspector-element-summary">
                  <span className="theme-color-swatch" style={{ backgroundColor: selectedElement.backgroundColor }} />
                  <input
                    aria-label="组件名称"
                    value={selectedElement.name}
                    onChange={(event) => updateElement(selectedElement.id, { name: event.target.value })}
                  />
                  {renderElementLockButton(selectedElement)}
                </div>
                <label className="inspector-field">
                  <span>内容绑定</span>
                  <ThemedSelect
                    ariaLabel="内容绑定"
                    value={selectedElement.binding}
                    options={bindingOptions}
                    onValueChange={(binding) => updateElement(selectedElement.id, {
                      binding,
                      ...(binding === 'slide.body' ? {} : { componentIds: [] }),
                      ...(binding === 'literal' ? {} : { decorationComponentIds: [] }),
                    })}
                  />
                </label>
                {selectedElement.binding === 'slide.body' && (
                  <div className="inspector-component-references">
                    <div className="inspector-section-title">应用的组件</div>
                    {selectedElement.componentIds.map((id) => {
                      const component = components.find((item) => item.id === id)
                      const label = component
                        ? `${component.type === 'list'
                          ? '列表'
                          : component.type === 'table' ? '表格' : '形状组合'} · ${component.name}`
                        : `缺失组件 · ${id}`
                      return (
                        <div className="inspector-component-row" key={id}>
                          <span>{label}</span>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`移除${label}`}
                            title={`移除${label}`}
                            onClick={() => updateElement(selectedElement.id, {
                              componentIds: selectedElement.componentIds.filter((componentId) => componentId !== id),
                            })}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      )
                    })}
                    {selectedElement.componentIds.length === 0 && (
                      <p className="inspector-component-empty">从画布上方的添加菜单选择列表、表格或形状组合。</p>
                    )}
                    {selectedElement.componentIds.length > 0 && (
                      <p className="inspector-component-empty">
                        组件样式由组件模板控制；请在“组件”工作区调整。此处颜色控制其他正文内容。
                      </p>
                    )}
                  </div>
                )}
                {selectedElement.decorationComponentIds.length > 0 && (
                  <div className="inspector-component-references">
                    <div className="inspector-section-title">外部装饰</div>
                    {selectedElement.decorationComponentIds.map((id) => {
                      const component = components.find((item) => item.id === id && item.type === 'shape')
                      const label = component
                        ? `形状组合 · ${component.name}`
                        : `缺失形状组件 · ${id}`
                      return (
                        <div className="inspector-component-row" key={id}>
                          <span>{label}</span>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`移除${label}`}
                            title={`移除${label}`}
                            onClick={() => updateElement(selectedElement.id, {
                              decorationComponentIds: selectedElement.decorationComponentIds.filter(
                                (componentId) => componentId !== id,
                              ),
                            })}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      )
                    })}
                    <p className="inspector-component-empty">该组件作为独立装饰显示，不依赖正文或文字内容。</p>
                  </div>
                )}
                {selectedElement.binding === 'literal' && (
                  <label className="inspector-field">
                    <span>固定文字</span>
                    <textarea value={selectedElement.text} rows={3} onChange={(event) => updateElement(selectedElement.id, { text: event.target.value })} />
                  </label>
                )}
                <div className="inspector-section-title">位置与尺寸</div>
                <div className="inspector-number-grid inspector-geometry-grid">
                  {([
                    ['x', 'X', 0, 99],
                    ['y', 'Y', 0, 99],
                    ['width', '宽', 0, 100],
                    ['height', '高', 0, 100],
                  ] as const).map(([key, label, min, suggestedMax]) => {
                    const max = key === 'x'
                      ? 100 - selectedElement.width
                      : key === 'y'
                        ? 100 - selectedElement.height
                        : key === 'width'
                          ? 100 - selectedElement.x
                          : key === 'height'
                            ? 100 - selectedElement.y
                            : suggestedMax
                    return (
                      <label className="inspector-field inspector-geometry-field" key={key}>
                        <span>{label}</span>
                        <span className="geometry-input">
                          <input
                            type="number"
                            min={min}
                            max={max}
                            step="0.1"
                            value={formatNumericInput(selectedElement[key])}
                            onChange={(event) => {
                              const value = Number(event.target.value)
                              if (Number.isFinite(value)) updateElement(selectedElement.id, { [key]: Math.max(min, Math.min(max, value)) })
                            }}
                          />
                          <span>%</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                <label className="inspector-field">
                  <span>字体大小{selectedElement.binding === 'slide.body' ? '（留空继承列表字号）' : ''}</span>
                  <input 
                    type="text"
                    inputMode="numeric"
                    value={fontSizeInput !== null ? fontSizeInput : selectedElement.fontSize ?? ''}
                    placeholder={selectedElement.binding === 'slide.body' ? '继承列表字号' : undefined}
                    onFocus={(event) => {
                      setFontSizeInput(selectedElement.fontSize === null ? '' : String(selectedElement.fontSize))
                      event.target.select()
                    }}
                    onChange={(event) => setFontSizeInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        commitFontSizeInput((event.target as HTMLInputElement).value)
                      } else if (event.key === 'Escape') {
                        setFontSizeInput(null)
                      }
                    }}
                    onBlur={(event) => {
                      if (fontSizeInput !== null) {
                        commitFontSizeInput(event.currentTarget.value)
                      }
                    }}
                  />
                </label>
            <div className="inspector-field">
              <span>字体</span>
              <ThemedSelect
                ariaLabel="字体"
                value={selectedElement.fontFamily ?? ''}
                options={commonFonts}
                onValueChange={(value) => updateElement(selectedElement.id, { fontFamily: value || undefined })}
              />
            </div>
            <div className="inspector-field">
              <span>文字颜色</span>
              <ThemeColorPicker
                label="文字"
                color={selectedElement.color}
                opacity={selectedElement.colorOpacity ?? (
                  selectedElement.binding === 'slide.body' && selectedElement.componentIds.length > 0 ? 0 : 100
                )}
                onChange={(color, opacity) => updateElement(selectedElement.id, { color, colorOpacity: opacity })}
              />
            </div>
            <div className="inspector-field">
              <span>背景颜色</span>
              <ThemeColorPicker
                label="背景"
                color={selectedElement.backgroundColor}
                opacity={selectedElement.backgroundOpacity ?? 100}
                onChange={(color, opacity) => updateElement(selectedElement.id, { backgroundColor: color, backgroundOpacity: opacity })}
              />
            </div>
            <div className="inspector-field">
              <span>边框颜色</span>
              <ThemeColorPicker
                label="边框"
                color={selectedElement.borderColor}
                opacity={selectedElement.borderOpacity ?? 100}
                onChange={(color, opacity) => updateElement(selectedElement.id, { borderColor: color, borderOpacity: opacity })}
              />
            </div>
            {selectedElement.backgroundImage && (
              <>
                <div className="inspector-image">
                  {assets[selectedElement.backgroundImage] && <img src={assets[selectedElement.backgroundImage]} alt="组件背景预览" />}
                  <code>{selectedElement.backgroundImage}</code>
                  <button type="button" className="button button-secondary" onClick={() => updateElement(selectedElement.id, { backgroundImage: undefined })}>移除图片</button>
                </div>
                <label className="inspector-field">
                  <span>背景图片填充方式</span>
                  <ThemedSelect
                    ariaLabel="背景图片填充方式"
                    value={selectedElement.backgroundFit ?? 'cover'}
                    options={backgroundFitOptions}
                    onValueChange={(backgroundFit) => updateElement(selectedElement.id, { backgroundFit })}
                  />
                </label>
                {selectedElement.backgroundFit !== 'stretch' && (
                  <>
                    <label className="inspector-field inspector-range-field">
                      <span>水平位置 <output>{selectedElement.backgroundPositionX ?? 50}%</output></span>
                      <input
                        type="range"
                        aria-label="背景图片水平位置"
                        {...imageRangeHistoryProps}
                        min="0"
                        max="100"
                        value={selectedElement.backgroundPositionX ?? 50}
                        onChange={(event) => updateElement(selectedElement.id, { backgroundPositionX: Number(event.target.value) })}
                      />
                    </label>
                    <label className="inspector-field inspector-range-field">
                      <span>垂直位置 <output>{selectedElement.backgroundPositionY ?? 50}%</output></span>
                      <input
                        type="range"
                        aria-label="背景图片垂直位置"
                        {...imageRangeHistoryProps}
                        min="0"
                        max="100"
                        value={selectedElement.backgroundPositionY ?? 50}
                        onChange={(event) => updateElement(selectedElement.id, { backgroundPositionY: Number(event.target.value) })}
                      />
                    </label>
                  </>
                )}
                {selectedElement.backgroundFit === 'custom' && (
                  <label className="inspector-field inspector-range-field">
                    <span>自定义缩放 <output>{selectedElement.backgroundScale ?? 100}%</output></span>
                    <input
                      type="range"
                      aria-label="背景图片自定义缩放"
                      {...imageRangeHistoryProps}
                      min="10"
                      max="500"
                      value={selectedElement.backgroundScale ?? 100}
                      onChange={(event) => updateElement(selectedElement.id, { backgroundScale: Number(event.target.value) })}
                    />
                  </label>
                )}
              </>
            )}
            <details className="inspector-advanced">
              <summary>更多背景选项</summary>
              <label className="inspector-field">
                <span>背景图片</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!canSave || uploading} onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  void uploadBackground(file)
                }} />
              </label>
            </details>
            <div className="inspector-field">
              <span>对齐方式</span>
              <div className="alignment-buttons" role="group" aria-label="文字对齐">
                <button type="button" className={selectedElement.align === 'left' ? 'selected' : ''} aria-label="左对齐" aria-pressed={selectedElement.align === 'left'} onClick={() => updateElement(selectedElement.id, { align: 'left' })}><AlignLeft size={14} /></button>
                <button type="button" className={selectedElement.align === 'center' ? 'selected' : ''} aria-label="居中对齐" aria-pressed={selectedElement.align === 'center'} onClick={() => updateElement(selectedElement.id, { align: 'center' })}><AlignCenter size={14} /></button>
                <button type="button" className={selectedElement.align === 'right' ? 'selected' : ''} aria-label="右对齐" aria-pressed={selectedElement.align === 'right'} onClick={() => updateElement(selectedElement.id, { align: 'right' })}><AlignRight size={14} /></button>
                <button type="button" className={selectedElement.align === 'justify' ? 'selected' : ''} aria-label="两端对齐" aria-pressed={selectedElement.align === 'justify'} onClick={() => updateElement(selectedElement.id, { align: 'justify' })}><AlignJustify size={14} /></button>
              </div>
            </div>
              </>
            )}
            <div className="inspector-field">
              <span>图层</span>
              <div className="inspector-button-group">
                <button type="button" className="button button-secondary" aria-label="置于最底层" onClick={() => moveElementToBack(selectedElement.id)}><ChevronsDown size={14} /></button>
                <button type="button" className="button button-secondary" aria-label="下移一层" onClick={() => moveElementDown(selectedElement.id)}><ChevronDown size={14} /></button>
                <button type="button" className="button button-secondary" aria-label="上移一层" onClick={() => moveElementUp(selectedElement.id)}><ChevronUp size={14} /></button>
                <button type="button" className="button button-secondary" aria-label="置于最顶层" onClick={() => moveElementToFront(selectedElement.id)}><ChevronsUp size={14} /></button>
              </div>
            </div>
            <button type="button" className="button button-secondary inspector-copy-button" onClick={() => duplicateElement(selectedElement.id)}>
              <Copy size={14} /> 复制组件
            </button>
            <button type="button" className="inspector-delete-button" onClick={() => {
              deleteElements([selectedElement.id])
            }}>
              <Trash2 size={14} /> 删除组件
            </button>
          </>
        ) : (
          <div className="inspector-empty">
            <h3>全局属性</h3>
            <p>设置当前主题的全局颜色与字体。</p>
            <div className="global-properties-panel">
              <h4>颜色</h4>
              <div className="theme-color-grid">
                {colorFields.map(([key, label]) => (
                  <label className="theme-color-field" key={key}>
                    <span>{label}</span>
                    <ThemeColorPicker
                      label={label}
                      color={theme.colors[key]}
                      opacity={theme.colorOpacities[key]}
                      onChange={(color, opacity) => commitTheme({
                        ...theme,
                        colors: { ...theme.colors, [key]: color },
                        colorOpacities: { ...theme.colorOpacities, [key]: opacity },
                      })}
                    />
                  </label>
                ))}
              </div>
              <h4>字体</h4>
              {fontFields.map(([key, label]) => (
                <div className="theme-field" key={key}>
                  <span>{label}</span>
                  <ThemedSelect
                    ariaLabel={label}
                    value={theme.typography[key]}
                    options={globalFonts}
                    onValueChange={(value) => commitTheme({
                      ...theme,
                      typography: { ...theme.typography, [key]: value },
                    })}
                  />
                </div>
              ))}
              <label className="theme-field">
                <span>代码文字大小</span>
                <div className="theme-code-font-size-field">
                  <input
                    type="number"
                    min={8}
                    max={48}
                    step={1}
                    value={theme.typography.codeFontSize}
                    onChange={(event) => {
                      const codeFontSize = event.currentTarget.valueAsNumber
                      if (!Number.isFinite(codeFontSize)) return
                      commitTheme({
                        ...theme,
                        typography: { ...theme.typography, codeFontSize },
                      })
                    }}
                  />
                  <span>px</span>
                </div>
              </label>
              <label className="theme-field">
                <span>代码行距</span>
                <div className="theme-code-font-size-field">
                  <input
                    type="number"
                    min={1}
                    max={3}
                    step={0.1}
                    value={theme.typography.codeLineHeight ?? 1.5}
                    onChange={(event) => {
                      const codeLineHeight = event.currentTarget.valueAsNumber
                      if (!Number.isFinite(codeLineHeight)) return
                      commitTheme({
                        ...theme,
                        typography: { ...theme.typography, codeLineHeight },
                      })
                    }}
                  />
                  <span>倍</span>
                </div>
              </label>
              <h4>页面切换</h4>
              <div className="theme-field">
                <span>切换效果</span>
                <ThemedSelect
                  ariaLabel="页面切换效果"
                  value={pageTransition.effect}
                  options={[
                    { value: 'none', label: '无动画' },
                    { value: 'fade', label: '淡入淡出' },
                    { value: 'slide', label: '滑动' },
                    { value: 'zoom', label: '缩放' },
                  ]}
                  onValueChange={(value) => commitTheme({
                    ...theme,
                    pageTransition: {
                      ...pageTransition,
                      effect: value as PresentationTheme['pageTransition']['effect'],
                    },
                  })}
                />
              </div>
              {pageTransition.effect !== 'none' && (
                <label className="theme-field">
                  <span>切换时长</span>
                  <div className="theme-code-font-size-field">
                    <input
                      type="number"
                      min={100}
                      max={1500}
                      step={50}
                      value={pageTransition.durationMs}
                      onChange={(event) => {
                        const durationMs = event.currentTarget.valueAsNumber
                        if (!Number.isFinite(durationMs)) return
                        commitTheme({
                          ...theme,
                          pageTransition: { ...pageTransition, durationMs },
                        })
                      }}
                    />
                    <span>ms</span>
                  </div>
                </label>
              )}
            </div>
          </div>
        )}
        {operationError && <p className="theme-operation-error" role="alert">{operationError}</p>}
        <p className="theme-save-hint">
          {!canSave
            ? '示例模式仅供预览；打开项目后可保存主题和布局。'
            : isDirty
              ? '项目有未保存的更改，可使用顶部“保存”或 Cmd/Ctrl+S 保存。'
              : '更改会即时预览；保存后写入项目主题 YAML。'}
        </p>
      </aside>
    </section>
  )
}
