import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { buildExportHtml, buildPresentationArchive } from './exportHtml'
import type { Presentation } from '../core/model'
import { defaultTheme } from '../project/domain/theme'
import { createDefaultReusableComponent } from '../project/domain/reusableComponent'
import { createEmptyShapeGraphicDocument } from '../project/domain/shapeGraphic'
import { parsePresentation } from '../markdown/parsePresentation'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('buildExportHtml', () => {
  it('creates a standalone player with embedded KaTeX fonts and browser fullscreen', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const presentation: Presentation = {
      metadata: { title: '课件 <安全>', theme: 'classroom', numberedHeadings: true },
      outline: [],
      slides: [
        {
          id: 'slide-1',
          type: 'content',
          title: '公式',
          layout: 'single',
          html: '<p>方程</p>',
        },
      ],
    }

    const html = buildExportHtml(presentation, assets)

    expect(html).toContain('<title>课件 &lt;安全&gt;</title>')
    expect(html).toContain('document.documentElement.requestFullscreen()')
    expect(html).toContain('data:font/woff2;base64,')
    expect(html).toContain('id="next"')
    expect(html).toContain('html:fullscreen .player-controls{display:none}')
    expect(html).toContain("event.code === 'Space'")
    expect(html).toContain('class="presentation-slide slide layout-canvas layout-content layout-single"')
    expect(html).toContain('.toc-list button')
    expect(html).toContain('3.125cqw')

    const customizedHtml = buildExportHtml(presentation, assets, {
      ...defaultTheme,
      colors: { ...defaultTheme.colors, background: '#112233' },
    })
    expect(customizedHtml).toContain('--slide-background:#112233')
    expect(customizedHtml).toContain('style="--slide-background:#112233')

    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))))
    const archive = await buildPresentationArchive(presentation, assets)
    const zip = await JSZip.loadAsync(archive)
    const exportedHtml = await zip.file('index.html')?.async('string')
    expect(exportedHtml).toContain('document.documentElement.requestFullscreen()')
  })

  it('renders selected layout bindings and embeds local background images in the exported HTML', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const presentation: Presentation = {
      metadata: {
        title: '课程标题',
        subtitle: '第一章',
        author: '教师',
        department: '院系',
        theme: 'classroom',
        numberedHeadings: true,
      },
      outline: [],
      slides: [{
        id: 'cover',
        type: 'cover',
        title: '课程标题',
        layout: 'title',
        html: '',
      }],
    }
    const coverBackground = 'data:image/jpeg;base64,YmFja2dyb3VuZA=='
    const coverLayout = defaultTheme.layouts.cover
    const html = buildExportHtml(
      presentation,
      assets,
      {
        ...defaultTheme,
        layouts: {
          ...defaultTheme.layouts,
          cover: {
            ...coverLayout,
            elements: coverLayout.elements.map((element, index) => index === 0
              ? { ...element, backgroundImage: 'assets/cover.jpg' }
              : element),
          },
        },
      },
      { 'assets/cover.jpg': coverBackground },
    )

    expect(html).toContain('data-layout-id="cover"')
    expect(html).toContain(coverBackground)
    expect(html).toContain('课程标题')
    expect(html).toContain('第一章')
    expect(html).toContain('教师')
    expect(html).toContain('院系')
  })

  it('applies moved content-block positions in the exported player', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const presentation: Presentation = {
      metadata: { title: '移动位置', theme: 'classroom', numberedHeadings: false },
      outline: [],
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: '移动位置',
        layout: 'single',
        html: '<p data-markdeck-id="source-42">复制的内容</p>',
      }],
    }

    const html = buildExportHtml(
      presentation,
      assets,
      defaultTheme,
      {},
      [],
      createEmptyShapeGraphicDocument(),
      { 'slide-1': { 'source-42': { offsetX: 24, offsetY: -10 } } },
    )

    expect(html).toContain('data-markdeck-id="source-42"')
    expect(html).toContain('const contentBlockPositions = {"slide-1":{"source-42":{"offsetX":24,"offsetY":-10}}};')
    expect(html).toContain("block.classList.add('has-content-position')")
    expect(html).toContain("block.style.setProperty('--markdeck-content-offset-x', position.offsetX + '%')")
  })

  it('includes generated reusable component styles in exported slides', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const component = createDefaultReusableComponent('list', 'bullet-list', '圆点列表')
    const presentation = await parsePresentation(`:::component{type="list" id="bullet-list"}
- Repeated style
:::`, [component])

    const html = buildExportHtml(presentation, assets, defaultTheme)

    expect(html).toContain('Repeated style')
    expect(html).toContain('.reusable-component-instance-0>ul>li')
  })

  it('exports theme-applied reusable component styles for body regions', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const component = createDefaultReusableComponent('table', 'theme-table', '主题表格')
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')
    const theme = {
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: [{ ...bodyElement, componentIds: [component.id] }],
        },
      },
    }
    const presentation: Presentation = {
      metadata: { title: '主题组件导出', theme: 'classroom', numberedHeadings: true },
      outline: [],
      slides: [{
        id: 'content-slide',
        type: 'content',
        title: '主题组件导出',
        layout: 'content',
        html: '<table><thead><tr><th>表头</th></tr></thead><tbody><tr><td>单元格</td></tr></tbody></table>',
      }],
    }

    const html = buildExportHtml(presentation, assets, theme, {}, [component])

    expect(html).toContain('.layout-element[data-element-id="content-body"] .layout-element-content>table')
    expect(html).toContain('单元格')
  })

  it('exports shared shape definitions as page-owned instances with independent text', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const component = createDefaultReusableComponent('shape', 'shared-shape', '共享形状')
    if (component.type !== 'shape') throw new Error('Expected shape component')
    const presentation: Presentation = {
      metadata: { title: '页面实例', theme: 'classroom', numberedHeadings: false },
      outline: [],
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: '页面实例',
        layout: 'single',
        html: '<p>正文</p>',
      }],
    }
    const document = createEmptyShapeGraphicDocument()
    document.slides['slide-1'] = {
      instances: [{
        id: 'eb77668e-8e95-47fb-a688-f5916f91a82b',
        componentId: component.id,
        x: 10,
        y: 20,
        width: 40,
        height: 30,
        zIndex: 0,
        textBindings: [{ shapeId: component.shapes[0]!.id, text: '页面独立文字' }],
      }],
    }

    const html = buildExportHtml(presentation, assets, defaultTheme, {}, [component], document)

    expect(html).toContain('页面独立文字')
    expect(html).toContain('shape-graphic-instance')
  })
})
