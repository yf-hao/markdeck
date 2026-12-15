import { describe, expect, it } from 'vitest'
import {
  createDefaultShapeElement,
  createDefaultReusableComponent,
  getShapeComponentTextShapeId,
  getShapeComponentBounds,
  reusableComponentSchema,
  updateListComponentItemStyle,
} from './reusableComponent'

describe('reusable component schema', () => {
  it('creates a normalized list component with one reusable item style', () => {
    expect(createDefaultReusableComponent('list', 'bullet-list', '圆点列表')).toMatchObject({
      schemaVersion: 1,
      type: 'list',
      itemStyle: {
        marker: 'disc',
        markerOverlay: 'none',
        markerColor: '#2874e8',
        backgroundColor: 'transparent',
        fontSize: 18,
        markerSize: 8,
        markerSpacing: 8,
        markerOffsetX: 0,
        markerOffsetY: 0,
        itemSpacing: 12,
      },
      alternateItemStyles: [],
    })
  })

  it('creates and validates a reusable group of shapes', () => {
    const component = createDefaultReusableComponent('shape', 'shape-group', '形状组合')
    expect(component).toMatchObject({
      type: 'shape',
      layout: { widthPercent: 100, paddingEm: 0.5 },
      textShapeId: 'shape-1',
      shapes: [{
        id: 'shape-1',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        fillOpacity: 16,
      }],
    })
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const firstShape = component.shapes[0]
    if (!firstShape) throw new Error('Expected a default shape.')

    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [
        ...component.shapes,
        { id: 'line-1', type: 'line', x1: 0, y1: 0, x2: 100, y2: 100 },
      ],
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [{ ...firstShape, fillColor: 'red' }],
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [firstShape, firstShape],
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [{ ...firstShape, x: 50, y: 50, width: 50, height: 50 }],
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [{ ...firstShape, x: 100, y: 100, width: 50, height: 50 }],
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [{ ...firstShape, x: 101, width: 50 }],
    }).success).toBe(false)
  })

  it('accepts explicit shape text colors while leaving older components theme-inherited', () => {
    const component = createDefaultReusableComponent('shape', 'colored-shape', '文字颜色')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')

    expect(component.textColor).toBeUndefined()
    expect(reusableComponentSchema.safeParse({
      ...component,
      textColor: '#123456',
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...component,
      textColor: 'red',
    }).success).toBe(false)
  })

  it('allows component text on only a rectangle and defaults legacy groups to their first rectangle', () => {
    const component = createDefaultReusableComponent('shape', 'text-host', '文字承载形状')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const rectangle = component.shapes[0]
    if (!rectangle || rectangle.type !== 'rectangle') throw new Error('Expected a rectangle.')
    const line = createDefaultShapeElement('line', 'line-1')

    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [...component.shapes, line],
      textShapeId: null,
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...component,
      shapes: [...component.shapes, line],
      textShapeId: line.id,
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...component,
      textShapeId: 'missing-shape',
    }).success).toBe(false)

    const legacyComponent = { ...component }
    delete legacyComponent.textShapeId
    expect(getShapeComponentTextShapeId(legacyComponent)).toBe(rectangle.id)
  })

  it('creates rectangles at the origin and lines across the canvas center', () => {
    expect(createDefaultShapeElement('rectangle', 'new-rectangle')).toMatchObject({
      x: 0,
      y: 0,
      width: 50,
      height: 50,
    })
    expect(createDefaultShapeElement('line', 'new-line')).toMatchObject({
      x1: 25,
      y1: 50,
      x2: 75,
      y2: 50,
    })
  })

  it('expands shape component bounds to include decorations outside the base artboard', () => {
    const component = createDefaultReusableComponent('shape', 'shape-bounds', '外部装饰')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const firstShape = component.shapes[0]
    if (!firstShape) throw new Error('Expected a default shape.')
    const shapes = [
      firstShape,
      { ...firstShape, id: 'outside', x: 100, y: 80, width: 40, height: 30 },
    ]

    expect(getShapeComponentBounds(shapes)).toEqual({
      x: 0,
      y: 0,
      width: 140,
      height: 110,
    })
  })

  it('updates inherited list text color without replacing the alternate background', () => {
    const component = createDefaultReusableComponent('list', 'alternating-list', '交替列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.alternateItemStyles = [{
      ...component.itemStyle,
      backgroundColor: '#f4f7fb',
    }]

    const updated = updateListComponentItemStyle(component, { textColor: '#123456' })

    expect(updated.itemStyle.textColor).toBe('#123456')
    expect(updated.alternateItemStyles[0]).toMatchObject({
      textColor: '#123456',
      backgroundColor: '#f4f7fb',
    })
  })

  it('defaults the marker size when loading an older list component', () => {
    const list = createDefaultReusableComponent('list', 'legacy-list', '旧列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')
    const { markerSize, markerOverlay, ...legacyStyle } = list.itemStyle
    expect(markerSize).toBe(8)
    expect(markerOverlay).toBe('none')

    expect(reusableComponentSchema.parse({
      ...list,
      itemStyle: legacyStyle,
    })).toMatchObject({ itemStyle: { markerSize: 8, markerOverlay: 'none' } })
  })

  it('accepts a table with one or two alternating body row styles', () => {
    const oneRowStyle = createDefaultReusableComponent('table', 'simple-table', '简洁表格')
    if (oneRowStyle.type !== 'table') throw new Error('Expected a table component.')
    expect(oneRowStyle.headerStyle.backgroundColor).toBe('transparent')
    expect(oneRowStyle.bodyRowStyles[0].backgroundColor).toBe('transparent')

    const alternating = reusableComponentSchema.parse({
      ...oneRowStyle,
      bodyRowStyles: [{ backgroundColor: '#ffffff' }, { backgroundColor: '#f4f7fb' }],
    })

    expect(alternating.type).toBe('table')
    if (alternating.type === 'table') expect(alternating.bodyRowStyles).toHaveLength(2)
  })

  it('accepts transparent component backgrounds and preserves configured colors', () => {
    const list = createDefaultReusableComponent('list', 'transparent-list', '透明列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')

    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, backgroundColor: 'transparent' },
    }).success).toBe(true)
    expect(reusableComponentSchema.parse({
      ...list,
      itemStyle: { ...list.itemStyle, backgroundColor: '#ffffff' },
    })).toMatchObject({ itemStyle: { backgroundColor: '#ffffff' } })
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, backgroundColor: 'invalid' },
    }).success).toBe(false)
  })

  it('accepts supported custom image data and rejects custom markers without image data', () => {
    const list = createDefaultReusableComponent('list', 'custom-marker-list', '自定义符号列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')

    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: {
        ...list.itemStyle,
        marker: 'custom-image',
        markerImageDataUrl: 'data:image/png;base64,AA==',
      },
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, marker: 'custom-image' },
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: {
        ...list.itemStyle,
        marker: 'custom-image',
        markerImageDataUrl: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
      },
    }).success).toBe(true)
  })

  it('allows decimal and alphabet overlays on image and geometric markers', () => {
    const list = createDefaultReusableComponent('list', 'composite-marker-list', '复合符号列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')

    const customImageStyle = {
      ...list.itemStyle,
      marker: 'custom-image' as const,
      markerImageDataUrl: 'data:image/png;base64,AA==',
    }

    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...customImageStyle, markerOverlay: 'decimal' },
    }).success).toBe(true)
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...customImageStyle, markerOverlay: 'lower-alpha' },
    }).success).toBe(true)
    for (const marker of ['disc', 'circle', 'square'] as const) {
      expect(reusableComponentSchema.safeParse({
        ...list,
        itemStyle: { ...list.itemStyle, marker, markerOverlay: 'decimal' },
      }).success).toBe(true)
    }
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, marker: 'decimal', markerOverlay: 'decimal' },
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...customImageStyle, markerOverlay: 'upper-alpha' },
    }).success).toBe(false)
  })

  it('accepts marker-to-text spacing and indent above 96', () => {
    const list = createDefaultReusableComponent('list', 'spaced-list', '间距列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')

    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, markerSpacing: 97, indent: 120 },
    }).success).toBe(true)
  })

  it('rejects marker sizes outside the supported range', () => {
    const list = createDefaultReusableComponent('list', 'sized-list', '尺寸列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')

    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, markerSize: 97 },
    }).success).toBe(false)
  })

  it('rejects marker position offsets outside the supported range', () => {
    const list = createDefaultReusableComponent('list', 'offset-list', '位置列表')
    if (list.type !== 'list') throw new Error('Expected a list component.')

    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, markerOffsetX: 25 },
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...list,
      itemStyle: { ...list.itemStyle, markerOffsetY: -25 },
    }).success).toBe(false)
  })

  it('rejects invalid identifiers, colors and more than two table row styles', () => {
    const table = createDefaultReusableComponent('table', 'table-a', '表格')
    if (table.type !== 'table') throw new Error('Expected a table component.')

    expect(reusableComponentSchema.safeParse({ ...table, id: '../outside' }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...table,
      headerStyle: { ...table.headerStyle, backgroundColor: 'invalid' },
    }).success).toBe(false)
    expect(reusableComponentSchema.safeParse({
      ...table,
      bodyRowStyles: [{}, {}, {}],
    }).success).toBe(false)
  })
})
