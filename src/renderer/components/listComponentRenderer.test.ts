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

    expect(styles).toContain('right:calc(100% + 1.25cqw)')
    expect(styles).toContain('data:image/svg+xml,%3Csvg')
    expect(styles).toContain('width:1.09375cqw;height:1.09375cqw')
    expect(styles).toContain('top:50%;transform:translate(0.234375cqw, calc(-50% - 0.085938cqw))')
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
    expect(styles).toContain('right:calc(100% + 0.9375cqw)')
    expect(styles).toContain('background-image:url("data:image/png;base64,iVBORw0KGgo=")')
    expect(styles).toContain('width:1.5625cqw;height:1.5625cqw')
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
    expect(styles).toContain('font-size:0.9375cqw;line-height:1')
    expect(styles).toContain('background-image:url("data:image/svg+xml;base64,PHN2Zy8+")')
  })

  it('uses the configured pixel size for numeric markers', () => {
    const component = createDefaultReusableComponent('list', 'numbered-marker', '数字列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.marker = 'decimal'
    component.itemStyle.markerSize = 19

    expect(renderListComponent(component, '.slide .component'))
      .toContain('font-size:1.484375cqw;line-height:1.484375cqw')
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

  it('lets the body region override the list item font size when configured', () => {
    const component = createDefaultReusableComponent('list', 'inherited-size', '继承字号列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')

    const styles = renderListComponent(component, '.slide .component', 'inherit')

    expect(styles).toContain('font-size:inherit')
    expect(styles).not.toContain('font-size:1.40625cqw')
  })

  it('resets paragraph margins inside list items so item spacing stays consistent', () => {
    const component = createDefaultReusableComponent('list', 'paragraph-list', '段落列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.itemSpacing = 24

    const styles = renderListComponent(component, '.slide .component')

    expect(styles).toContain('margin-bottom:1.875cqw')
    expect(styles).toContain('.slide .component>ul>li>p,.slide .component>ol>li>p{margin:0}')
  })

  it('applies the preview line-height override to paragraphs inside list items', () => {
    const component = createDefaultReusableComponent('list', 'paragraph-line-height', '段落行高')
    if (component.type !== 'list') throw new Error('Expected a list component.')

    const styles = renderListComponent(component, '.slide .component', undefined, '1.55')

    expect(styles).toContain(
      '.slide .component>ul>li>p,.slide .component>ol>li>p{margin:0;line-height:1.55}',
    )
  })

  it('reserves enough list indentation to keep large or shifted markers inside the content area', () => {
    const component = createDefaultReusableComponent('list', 'wide-marker', '大符号列表')
    if (component.type !== 'list') throw new Error('Expected a list component.')
    component.itemStyle.indent = 4
    component.itemStyle.markerSize = 24
    component.itemStyle.markerSpacing = 12
    component.itemStyle.markerOffsetX = -4

    expect(renderListComponent(component, '.slide .component')).toContain('padding-left:3.125cqw')
  })
})
