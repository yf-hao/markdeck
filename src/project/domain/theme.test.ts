import { describe, expect, it } from 'vitest'
import {
  copyThemeLayout,
  defaultTheme,
  getContrastRatio,
  parseTheme,
  serializeTheme,
  themeSchema,
} from './theme'

describe('presentation theme', () => {
  it('fills defaults when loading a legacy theme file', () => {
    expect(parseTheme('schemaVersion: 1\nname: classroom\n')).toEqual(defaultTheme)
  })

  it('round-trips an edited theme through YAML', () => {
    const theme = { ...defaultTheme, colors: { ...defaultTheme.colors, accent: '#123456' } }
    expect(parseTheme(serializeTheme(theme))).toEqual(theme)
  })

  it('fills border color defaults for older layout elements', () => {
    const cover = defaultTheme.layouts.cover
    const themeWithoutBorderColor = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element) => {
            if (element.type !== 'shape') return element
            const {
              borderColor: _borderColor,
              decorationComponentIds: _decorationComponentIds,
              ...shape
            } = element
            return shape
          }),
        },
      },
    }

    const parsedElement = themeSchema.parse(themeWithoutBorderColor).layouts.cover.elements[0]
    expect(parsedElement?.type === 'shape' && parsedElement.borderColor).toBe('#ffffff')
    expect(parsedElement?.type === 'shape' && parsedElement.decorationComponentIds).toEqual([])
  })

  it('stores reusable component references on body regions and defaults old elements to none', () => {
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    expect(bodyElement?.type === 'shape' && bodyElement.componentIds).toEqual([])
    expect(bodyElement?.type === 'shape' && bodyElement.decorationComponentIds).toEqual([])
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')

    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{ ...bodyElement, componentIds: ['list-template', 'table-template'] }],
        },
      },
    }

    expect(parseTheme(serializeTheme(theme)).layouts.content.elements[0]).toMatchObject({
      componentIds: ['list-template', 'table-template'],
    })
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        content: {
          ...theme.layouts.content,
          elements: [{ ...bodyElement, componentIds: ['bad/id'] }],
        },
      },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        content: {
          ...theme.layouts.content,
          elements: [{ ...bodyElement, componentIds: ['list-template', 'list-template'] }],
        },
      },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        content: {
          ...theme.layouts.content,
          elements: [{ ...bodyElement, binding: 'literal', componentIds: ['list-template'] }],
        },
      },
    }).success).toBe(false)
  })

  it('round-trips independent shape decorations and rejects them on non-literal elements', () => {
    const sourceShape = defaultTheme.layouts.cover.elements.find(
      (element) => element.type === 'shape',
    )
    if (!sourceShape || sourceShape.type !== 'shape') throw new Error('Expected a theme shape.')
    const decoration = {
      ...sourceShape,
      binding: 'literal' as const,
      text: '',
      componentIds: [],
      decorationComponentIds: ['shape-decoration'],
    }
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: { ...defaultTheme.layouts.cover, elements: [decoration] },
      },
    }

    expect(parseTheme(serializeTheme(theme)).layouts.cover.elements[0]).toMatchObject({
      binding: 'literal',
      text: '',
      decorationComponentIds: ['shape-decoration'],
    })
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        cover: {
          ...theme.layouts.cover,
          elements: [{ ...decoration, binding: 'slide.body' }],
        },
      },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        cover: {
          ...theme.layouts.cover,
          elements: [{
            ...decoration,
            decorationComponentIds: ['shape-decoration', 'shape-decoration'],
          }],
        },
      },
    }).success).toBe(false)
  })

  it('keeps body font size empty so list components can provide their own size', () => {
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')
    const inheritingBodyElement = { ...bodyElement, fontSize: null }
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [inheritingBodyElement],
        },
      },
    }

    const parsedTheme = themeSchema.parse(theme)
    expect(parsedTheme.layouts.content.elements[0]).toMatchObject({
      binding: 'slide.body',
      fontSize: null,
    })
    expect(parseTheme(serializeTheme(parsedTheme)).layouts.content.elements[0]).toMatchObject({
      binding: 'slide.body',
      fontSize: null,
    })

    const legacyShape = defaultTheme.layouts.cover.elements.find((element) => element.type === 'shape')
    if (!legacyShape || legacyShape.type !== 'shape') throw new Error('Expected a cover shape.')
    const { fontSize: _fontSize, ...legacyShapeWithoutFontSize } = legacyShape
    expect(themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: { ...defaultTheme.layouts.cover, elements: [legacyShapeWithoutFontSize] },
      },
    }).layouts.cover.elements[0]).toMatchObject({ fontSize: 32 })
  })

  it('accepts horizontal and vertical line geometry but rejects zero-length lines', () => {
    const horizontalLine = {
      id: 'horizontal-line',
      name: '水平线',
      x: 10,
      y: 50,
      width: 80,
      height: 0,
      type: 'line' as const,
      borderColor: '#000000',
    }
    const verticalLine = {
      ...horizontalLine,
      id: 'vertical-line',
      x: 50,
      y: 10,
      width: 0,
      height: 80,
      locked: true,
      lineDirection: 'vertical' as const,
    }
    const themeWithLines = (elements: typeof horizontalLine[]) => ({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: { ...defaultTheme.layouts.content, elements },
      },
    })

    const parsedHorizontal = themeSchema.parse(themeWithLines([horizontalLine]))
    expect(parsedHorizontal.layouts.content.elements[0])
      .toMatchObject({ lineDirection: 'horizontal', height: 0 })
    const parsedVertical = themeSchema.parse(themeWithLines([verticalLine]))
    expect(parsedVertical.layouts.content.elements[0])
      .toMatchObject({ lineDirection: 'vertical', locked: true, width: 0 })
    expect(parseTheme(serializeTheme(parsedVertical)).layouts.content.elements[0])
      .toMatchObject({ lineDirection: 'vertical', lineReversed: false, locked: true, width: 0, height: 80 })
    expect(themeSchema.safeParse(themeWithLines([{
      ...horizontalLine,
      width: 0,
    }])).success).toBe(false)
  })

  it('supports independent opacity values for rectangle colors', () => {
    const cover = defaultTheme.layouts.cover
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 1
            ? { ...element, backgroundOpacity: 45, colorOpacity: 80, borderOpacity: 25 }
            : element),
        },
      },
    }

    const parsed = themeSchema.parse(theme)
    expect(parsed.layouts.cover.elements[1]).toMatchObject({
      backgroundOpacity: 45,
      colorOpacity: 80,
      borderOpacity: 25,
    })
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 1
            ? { ...element, backgroundOpacity: 101 }
            : element),
        },
      },
    }).success).toBe(false)
  })

  it('validates and round-trips chapter progress bar settings', () => {
    const chapterProgress = {
      id: 'chapter-progress',
      name: '章节进度条',
      x: 7,
      y: 92,
      width: 86,
      height: 2,
      type: 'chapterProgress' as const,
      completedColor: '#b81d2e',
      completedOpacity: 90,
      remainingColor: '#a0a0a0',
      remainingOpacity: 80,
      showSeparators: true,
      separatorColor: '#ffffff',
      separatorOpacity: 100,
      separatorWidth: 4,
    }
    const themeWithProgress = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: { ...defaultTheme.layouts.content, elements: [chapterProgress] },
      },
    })

    expect(parseTheme(serializeTheme(themeWithProgress)).layouts.content.elements[0])
      .toMatchObject(chapterProgress)
    expect(themeSchema.safeParse({
      ...themeWithProgress,
      layouts: {
        ...themeWithProgress.layouts,
        content: {
          ...themeWithProgress.layouts.content,
          elements: [{ ...chapterProgress, separatorWidth: 25 }],
        },
      },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...themeWithProgress,
      layouts: {
        ...themeWithProgress.layouts,
        content: {
          ...themeWithProgress.layouts.content,
          elements: [{ ...chapterProgress, completedColor: 'red' }],
        },
      },
    }).success).toBe(false)
  })

  it('round-trips background image fit and crop settings', () => {
    const cover = defaultTheme.layouts.cover
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 0
            ? {
              ...element,
              backgroundImage: 'assets/background.png',
              backgroundFit: 'custom' as const,
              backgroundPositionX: 25,
              backgroundPositionY: 75,
              backgroundScale: 180,
            }
            : element),
        },
      },
    }

    expect(parseTheme(serializeTheme(theme)).layouts.cover.elements[0]).toMatchObject({
      backgroundFit: 'custom',
      backgroundPositionX: 25,
      backgroundPositionY: 75,
      backgroundScale: 180,
    })
    expect(themeSchema.safeParse({
      ...theme,
      layouts: {
        ...theme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 0
            ? { ...element, backgroundFit: 'unknown', backgroundScale: 501 }
            : element),
        },
      },
    }).success).toBe(false)
  })

  it.each(['horizontal', 'vertical'] as const)('round-trips the %s image fill mode', (backgroundFit) => {
    const cover = defaultTheme.layouts.cover
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 0
            ? { ...element, backgroundFit }
            : element),
        },
      },
    }

    expect(parseTheme(serializeTheme(theme)).layouts.cover.elements[0])
      .toMatchObject({ backgroundFit })
  })

  it('accepts justified text alignment in layout elements', () => {
    const cover = defaultTheme.layouts.cover
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 1
            ? { ...element, align: 'justify' as const }
            : element),
        },
      },
    }

    expect(themeSchema.parse(theme).layouts.cover.elements[1]).toMatchObject({ align: 'justify' })
  })

  it('stores multiple page layouts with typed content bindings', () => {
    const cover = defaultTheme.layouts.cover
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        'content-2': {
          ...defaultTheme.layouts.content,
          id: 'content-2',
          name: '正文 2',
          elements: [{
            ...defaultTheme.layouts.content.elements[0]!,
            id: 'section-title',
            binding: 'slide.title' as const,
          }],
        },
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 1
            ? { ...element, binding: 'presentation.title' as const }
            : element),
        },
      },
    }

    expect(parseTheme(serializeTheme(theme)).layouts['content-2']?.elements[0])
      .toMatchObject({ binding: 'slide.heading1' })
  })

  it('migrates legacy current-page title bindings to the level-one heading binding', () => {
    const legacyYaml = serializeTheme(defaultTheme)
      .replace('binding: slide.heading1', 'binding: slide.title')

    expect(parseTheme(legacyYaml).layouts.title.elements[0])
      .toMatchObject({ binding: 'slide.heading1' })
  })

  it('copies a layout into a different page type with new element IDs', () => {
    const source = defaultTheme.layouts.title
    const copied = copyThemeLayout(source, 'content-2', '正文页 2', 'content')

    expect(copied).toMatchObject({
      id: 'content-2',
      name: '正文页 2',
      pageType: 'content',
    })
    expect(copied.elements).toHaveLength(source.elements.length)
    copied.elements.forEach((element, index) => {
      expect(element.id).toBe(`content-2-element-${index + 1}`)
      expect(element.id).not.toBe(source.elements[index]?.id)
    })
    const sourceShape = source.elements.find((element) => element.type === 'shape')
    const copiedShape = copied.elements.find((element) => element.type === 'shape')
    if (!sourceShape || sourceShape.type !== 'shape' || !copiedShape || copiedShape.type !== 'shape') {
      throw new Error('Expected copied shape elements.')
    }
    expect(copiedShape.componentIds).toEqual(sourceShape.componentIds)
    expect(copiedShape.componentIds).not.toBe(sourceShape.componentIds)
    expect(copiedShape.decorationComponentIds).toEqual(sourceShape.decorationComponentIds)
    expect(copiedShape.decorationComponentIds).not.toBe(sourceShape.decorationComponentIds)

    const parsed = themeSchema.parse({
      ...defaultTheme,
      layouts: { ...defaultTheme.layouts, [copied.id]: copied },
      layoutDefaults: { ...defaultTheme.layoutDefaults, content: copied.id },
    })
    expect(parsed.layouts[copied.id]).toEqual(copied)
  })

  it('rejects rectangle coordinates outside the slide and mismatched default layouts', () => {
    const cover = defaultTheme.layouts.cover
    expect(themeSchema.safeParse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...cover,
          elements: cover.elements.map((element, index) => index === 1
            ? { ...element, x: 20, width: 90 }
            : element),
        },
      },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...defaultTheme,
      layoutDefaults: { ...defaultTheme.layoutDefaults, content: 'cover' },
    }).success).toBe(false)
  })

  it('rejects invalid colors, font CSS and out-of-range padding', () => {
    expect(themeSchema.safeParse({
      ...defaultTheme,
      colors: { ...defaultTheme.colors, accent: 'red' },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...defaultTheme,
      typography: { ...defaultTheme.typography, bodyFont: 'url(javascript:alert(1))' },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: defaultTheme.layouts.content.elements.map((element) => ({
            ...element,
            fontSize: 120,
          })),
        },
      },
    }).success).toBe(false)
    expect(themeSchema.safeParse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...defaultTheme.layouts.cover,
          elements: defaultTheme.layouts.cover.elements.map((element, index) => index === 0
            ? { ...element, backgroundImage: '../logo.png' }
            : element),
        },
      },
    }).success).toBe(false)
  })

  it('calculates text contrast ratios for accessibility feedback', () => {
    expect(getContrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
  })
})
