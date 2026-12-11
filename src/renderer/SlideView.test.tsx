import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Presentation } from '../core/model'
import { defaultTheme, themeSchema } from '../project/domain/theme'
import { createDefaultReusableComponent } from '../project/domain/reusableComponent'
import { getMarqueeSelection } from './marqueeSelection'
import { SlideView } from './SlideView'

describe('SlideView', () => {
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
      metadata: { title: 'Test', theme: 'classroom' },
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
      metadata: { title: 'Test', theme: 'classroom' },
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
      metadata: { title: 'Test', theme: 'classroom' },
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
      metadata: { title: 'Test', theme: 'classroom' },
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
