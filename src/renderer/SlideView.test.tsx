import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Presentation } from '../core/model'
import { defaultTheme, themeSchema } from '../project/domain/theme'
import { createDefaultReusableComponent } from '../project/domain/reusableComponent'
import { getMarqueeSelection } from './marqueeSelection'
import { SlideView } from './SlideView'

describe('SlideView', () => {
  it('renders each current-page heading level from its own binding', () => {
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'content-1',
        type: 'content',
        title: '正文',
        heading1: '1. Chapter',
        heading2: '1.1 Section',
        heading3: '1.1.1 Detail',
        layout: 'content',
        html: '<p>Body</p>',
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={defaultTheme}
      />,
    )

    expect(markup).toContain('1. Chapter')
    expect(markup).toContain('1.1 Section')
    expect(markup).toContain('1.1.1 Detail')
    expect(markup).toContain('<p>Body</p>')
  })

  it('uses the list template font size only when the theme body size is unset', () => {
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')

    const listComponent = createDefaultReusableComponent('list', 'list-template', '正文列表')
    if (listComponent.type !== 'list') throw new Error('Expected a list component.')
    listComponent.itemStyle.fontSize = 32
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'content-1',
        type: 'content',
        title: '正文',
        layout: 'content',
        html: '<ul><li>列表内容</li></ul>',
      }],
      outline: [],
    }
    const renderBodyFontSize = (fontSize: number | null) => {
      const theme = themeSchema.parse({
        ...defaultTheme,
        layouts: {
          ...defaultTheme.layouts,
          content: {
            ...defaultTheme.layouts.content,
            elements: [{
              ...bodyElement,
              fontSize,
              componentIds: [listComponent.id],
            }],
          },
        },
      })
      return renderToStaticMarkup(
        <SlideView
          slide={presentation.slides[0]}
          presentation={presentation}
          theme={theme}
          components={[listComponent]}
        />,
      )
    }

    const inheritedMarkup = renderBodyFontSize(null)
    expect(inheritedMarkup).toContain('font-size:2.5cqw')
    const overriddenMarkup = renderBodyFontSize(24)
    expect(overriddenMarkup).toContain('font-size:inherit')
    expect(overriddenMarkup).toContain('font-size:1.875cqw')
    expect(overriddenMarkup).not.toContain('font-size:2.5cqw')
  })

  it('applies body font-size overrides to Markdown component wrappers', () => {
    const listComponent = createDefaultReusableComponent('list', 'list-template', '正文列表')
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{
            ...bodyElement,
            componentIds: [listComponent.id],
            fontSize: 24,
          }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'content-1',
        type: 'content',
        title: '正文',
        layout: 'content',
        html: '<div class="reusable-component reusable-component-list reusable-component-instance-0"><ul><li>列表内容</li></ul></div>',
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
        components={[listComponent]}
      />,
    )

    expect(markup).toContain('.layout-element-content .reusable-component-list>ul>li{font-size:inherit}')
  })

  it('uses the theme default title layout to render section title slides', () => {
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        'custom-section-title': {
          ...defaultTheme.layouts.title,
          id: 'custom-section-title',
          elements: [{
            id: 'section-title-text',
            name: '章节标题',
            x: 10,
            y: 30,
            width: 80,
            height: 20,
            type: 'shape',
            binding: 'slide.title',
            text: '',
            backgroundColor: '#ffffff',
            borderColor: '#ffffff',
            color: '#123456',
            fontSize: 36,
            align: 'left',
            fontWeight: 'bold',
          }],
        },
      },
      layoutDefaults: {
        ...defaultTheme.layoutDefaults,
        title: 'custom-section-title',
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'section-title-1',
        type: 'title',
        title: '第一章',
        layout: 'title',
        html: '',
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
      />,
    )

    expect(markup).toContain('data-layout-id="custom-section-title"')
    expect(markup).toContain('第一章')
  })

  it('marquee-selects intersecting unlocked elements but excludes the canvas background', () => {
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [
            {
              id: 'background',
              name: '背景',
              x: 0,
              y: 0,
              width: 100,
              height: 100,
              type: 'shape',
              binding: 'literal',
              text: '',
            },
            {
              id: 'inside',
              name: '框内',
              x: 20,
              y: 20,
              width: 10,
              height: 10,
              type: 'shape',
              binding: 'literal',
              text: '',
            },
            {
              id: 'locked',
              name: '锁定组件',
              x: 25,
              y: 25,
              width: 10,
              height: 10,
              type: 'shape',
              locked: true,
              binding: 'literal',
              text: '',
            },
            {
              id: 'outside',
              name: '框外',
              x: 80,
              y: 80,
              width: 10,
              height: 10,
              type: 'shape',
              binding: 'literal',
              text: '',
            },
          ],
        },
      },
    })

    expect(getMarqueeSelection(theme.layouts.content.elements, {
      left: 15,
      top: 15,
      right: 40,
      bottom: 40,
    })).toEqual(new Set(['inside']))
  })

  it('renders line elements without shape-only color or binding properties', () => {
    const line = {
      id: 'test-line',
      name: '线段',
      x: 10,
      y: 50,
      width: 80,
      height: 0.5,
      type: 'line',
      borderColor: '#123456',
      borderWidth: 3.5,
      zIndex: 0,
    }
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [line],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{ id: 'slide-1', type: 'content', title: 'Test', layout: 'content', html: '' }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
        interactive
        selectedElementId="test-line"
        onResizeElement={() => {}}
      />,
    )

    expect(markup).toContain('data-element-id="test-line"')
    expect(markup).toContain('layout-element-line-wrapper is-selected')
    expect(markup).toContain('<svg')
    expect(markup).toContain('x1="0" y1="50" x2="100" y2="50"')
    expect(markup).toContain('stroke="rgba(18, 52, 86, 1)"')
    expect(markup).toContain('stroke-width="3.5"')
    expect(markup.match(/layout-resize-handle/g)).toHaveLength(2)
    expect(markup).not.toContain('layout-resize-n')
    expect(markup).not.toContain('data-binding=')
  })

  it('renders reversed diagonal line geometry using its stored endpoint direction', () => {
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{
            id: 'rising-line',
            name: '斜线',
            x: 10,
            y: 20,
            width: 40,
            height: 30,
            type: 'line',
            lineDirection: 'rising',
            lineReversed: true,
            borderColor: '#123456',
          }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{ id: 'slide-1', type: 'content', title: 'Test', layout: 'content', html: '' }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
      />,
    )

    expect(markup).toContain('x1="100" y1="0" x2="0" y2="100"')
  })

  it('renders chapter progress from the active heading and configured separator style', () => {
    const progressElement = {
      id: 'chapter-progress',
      name: '章节进度条',
      x: 7,
      y: 92,
      width: 86,
      height: 2,
      type: 'chapterProgress' as const,
      completedColor: '#b81d2e',
      completedOpacity: 100,
      remainingColor: '#a0a0a0',
      remainingOpacity: 100,
      showSeparators: true,
      separatorColor: '#ffffff',
      separatorOpacity: 100,
      separatorWidth: 4,
    }
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: { ...defaultTheme.layouts.content, elements: [progressElement] },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: 'Second chapter',
        layout: 'content',
        html: '',
        chapterProgress: { totalChapters: 4, currentChapter: 2 },
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
      />,
    )

    expect(markup).toContain('role="progressbar"')
    expect(markup).toContain('aria-valuenow="2"')
    expect(markup).toContain('aria-valuemax="4"')
    expect(markup.match(/chapter-progress-segment is-complete/g)).toHaveLength(2)
    expect(markup.match(/chapter-progress-segment is-remaining/g)).toHaveLength(2)
    expect(markup.match(/chapter-progress-separator/g)).toHaveLength(3)
    expect(markup).toContain('rgba(184, 29, 46, 1)')
    expect(markup).toContain('rgba(160, 160, 160, 1)')
  })

  it('shows all chapters complete when entering the final heading and omits disabled separators', () => {
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        title: {
          ...defaultTheme.layouts.title,
          elements: [{
            id: 'chapter-progress',
            name: '章节进度条',
            x: 7,
            y: 92,
            width: 86,
            height: 2,
            type: 'chapterProgress',
            showSeparators: false,
          }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'slide-1',
        type: 'title',
        title: '最后一章',
        layout: 'title',
        html: '',
        chapterProgress: { totalChapters: 4, currentChapter: 4 },
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
      />,
    )

    expect(markup).toContain('aria-valuenow="4"')
    expect(markup.match(/chapter-progress-segment is-complete/g)).toHaveLength(4)
    expect(markup).not.toContain('chapter-progress-separator')
  })

  it('applies referenced reusable styles to the body region', () => {
    const component = createDefaultReusableComponent('list', 'lesson-list', '课程列表')
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{ ...bodyElement, componentIds: [component.id] }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: 'Test',
        layout: 'content',
        html: '<ul><li>列表内容</li></ul>',
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
        components={[component]}
      />,
    )

    expect(markup).toContain('.layout-element[data-element-id="content-body"] .layout-element-content>ul')
    expect(markup).toContain('background-color:rgba(255, 255, 255, 0)')
    expect(markup).toContain('列表内容')

    const customizedTheme = themeSchema.parse({
      ...theme,
      layouts: {
        ...theme.layouts,
        content: {
          ...theme.layouts.content,
          elements: [{ ...bodyElement, componentIds: [component.id], backgroundOpacity: 75 }],
        },
      },
    })
    const customizedMarkup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={customizedTheme}
        components={[component]}
      />,
    )
    expect(customizedMarkup).toContain('background-color:rgba(255, 255, 255, 0.75)')
  })

  it('wraps body content in the selected shape text region and keeps other component styles', () => {
    const shapeComponent = createDefaultReusableComponent('shape', 'body-shape', '正文形状')
    const listComponent = createDefaultReusableComponent('list', 'body-list', '正文列表')
    if (shapeComponent.type !== 'shape') throw new Error('Expected a shape component.')
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{ ...bodyElement, componentIds: [shapeComponent.id, listComponent.id] }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: 'Test',
        layout: 'content',
        html: '<ul><li>列表内容</li></ul>',
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
        components={[shapeComponent, listComponent]}
      />,
    )

    expect(markup).toContain(
      '<div class="layout-element-content"><div class="reusable-component-text"><ul><li>列表内容</li></ul></div></div>',
    )
    expect(markup).toContain(
      '.layout-element[data-element-id="content-body"] .layout-element-content>.reusable-component-text{position:absolute;left:0%;top:0%;width:max-content;max-width:50%;height:auto',
    )
    expect(markup).toContain(
      '.layout-element[data-element-id="content-body"] .layout-element-content>.reusable-component-text>ul',
    )
  })

  it('renders a shape component as a standalone decoration without body content', () => {
    const component = createDefaultReusableComponent('shape', 'corner-decoration', '角落装饰')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const hostShape = defaultTheme.layouts.cover.elements.find(
      (element) => element.type === 'shape',
    )
    if (!hostShape || hostShape.type !== 'shape') throw new Error('Expected a theme shape.')
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        cover: {
          ...defaultTheme.layouts.cover,
          elements: [{
            ...hostShape,
            id: 'standalone-decoration',
            binding: 'literal',
            text: '',
            componentIds: [],
            decorationComponentIds: [component.id],
          }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{
        id: 'cover-1',
        type: 'cover',
        title: '',
        layout: 'cover',
        html: '',
      }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
        components={[component]}
      />,
    )

    expect(markup).toContain('data-element-id="standalone-decoration"')
    expect(markup).toContain('.layout-element[data-element-id="standalone-decoration"]::after')
    expect(markup).not.toContain('layout-element-content')
    expect(markup).not.toContain('Test')
  })

  it('does not expose selection handles for a locked line', () => {
    const theme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{
            id: 'locked-line',
            name: '锁定线段',
            x: 10,
            y: 50,
            width: 80,
            height: 0,
            type: 'line',
            locked: true,
            borderColor: '#123456',
          }],
        },
      },
    })
    const presentation: Presentation = {
      metadata: { title: 'Test', theme: 'classroom', numberedHeadings: true },
      slides: [{ id: 'slide-1', type: 'content', title: 'Test', layout: 'content', html: '' }],
      outline: [],
    }

    const markup = renderToStaticMarkup(
      <SlideView
        slide={presentation.slides[0]}
        presentation={presentation}
        theme={theme}
        interactive
        selectedElementIds={new Set(['locked-line'])}
        onResizeElement={() => {}}
      />,
    )

    expect(markup).toContain('data-element-id="locked-line"')
    expect(markup).not.toContain('is-selected')
    expect(markup).not.toContain('layout-resize-handle')
  })
})
