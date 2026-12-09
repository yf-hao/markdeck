import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Presentation } from '../core/model'
import { defaultTheme, themeSchema } from '../project/domain/theme'
import { SlideView } from './SlideView'

describe('SlideView', () => {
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
})
