import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../../project/domain/reusableComponent'
import { renderListComponent } from './listComponentRenderer'

describe('renderListComponent', () => {
  it('renders built-in SVG markers with configured size and text gap', () => {
    const component = createDefaultReusableComponent('list', 'spaced-marker', '间距列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.markerSpacing = 16
    component.itemStyle.markerSize = 14
    component.itemStyle.markerOffsetX = 3
    component.itemStyle.markerOffsetY = -2

    const styles = renderListComponent(component, '.slide .component')

    expect(styles).toContain('right:calc(100% + 16px)')
    expect(styles).toContain('data:image/svg+xml,%3Csvg')
    expect(styles).toContain('width:14px;height:14px')
    expect(styles).toContain('top:50%;transform:translate(3px, calc(-50% - 1.1px))')
    expect(styles).toContain('list-style-type:none')
  })

  it('renders custom PNG markers at the configured size', () => {
    const component = createDefaultReusableComponent('list', 'image-marker', '图片符号列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')

    component.itemStyle.marker = 'custom-image'
    component.itemStyle.markerImageDataUrl = 'data:image/png;base64,iVBORw0KGgo='
    component.itemStyle.markerSpacing = 12
    component.itemStyle.markerSize = 20

    const styles = renderListComponent(component, '.slide .component')

    expect(styles).toContain('list-style-type:none')
    expect(styles).toContain('right:calc(100% + 12px)')
    expect(styles).toContain('background-image:url("data:image/png;base64,iVBORw0KGgo=")')
    expect(styles).toContain('width:20px;height:20px')
    expect(styles).toContain('.slide .component>ul>li::before')
  })

  it.each([
    ['decimal', 'counter(list-item)'],
    ['lower-alpha', 'counter(list-item, lower-alpha)'],
  ] as const)('overlays %s on a custom image marker', (markerOverlay, markerContent) => {
    const component = createDefaultReusableComponent('list', 'composite-marker', '复合符号列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')

    component.itemStyle.marker = 'custom-image'
    component.itemStyle.markerImageDataUrl = 'data:image/svg+xml;base64,PHN2Zy8+'
    component.itemStyle.markerOverlay = markerOverlay
    component.itemStyle.markerSize = 20

    const styles = renderListComponent(component, '.slide .component')

    expect(styles).toContain(`content:${markerContent}`)
    expect(styles).toContain('display:grid;place-items:center')
    expect(styles).toContain('font-size:12px;line-height:1')
    expect(styles).toContain('background-image:url("data:image/svg+xml;base64,PHN2Zy8+")')
  })

  it('uses the configured pixel size for numeric markers', () => {
    const component = createDefaultReusableComponent('list', 'numbered-marker', '数字列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.marker = 'decimal'
    component.itemStyle.markerSize = 19

    expect(renderListComponent(component, '.slide .component')).toContain('font-size:19px;line-height:19px')
  })

  it('keeps link text inside list items in the configured component color', () => {
    const component = createDefaultReusableComponent('list', 'colored-links', '链接列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.textColor = '#000000'
    component.alternateItemStyles = [{
      ...component.itemStyle,
      textColor: '#123456',
      backgroundColor: '#f4f7fb',
    }]

    const styles = renderListComponent(component, '.slide .component')

    expect(styles).toContain('.slide .component>ul>li a,.slide .component>ol>li a{color:#000000}')
    expect(styles).toContain('.slide .component>ul>li:nth-child(even) a,.slide .component>ol>li:nth-child(even) a{color:#123456}')
  })

  it('reserves enough list indentation to keep large or shifted markers inside the content area', () => {
    const component = createDefaultReusableComponent('list', 'wide-marker', '大符号列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.indent = 4
    component.itemStyle.markerSize = 24
    component.itemStyle.markerSpacing = 12
    component.itemStyle.markerOffsetX = -4

    expect(renderListComponent(component, '.slide .component')).toContain('padding-left:40px')
  })
})
