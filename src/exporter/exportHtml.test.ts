import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { buildExportHtml, buildPresentationArchive } from './exportHtml'
import type { Presentation } from '../core/model'
import { defaultTheme } from '../project/domain/theme'
import { createDefaultReusableComponent } from '../project/domain/reusableComponent'
import { createEmptyShapeGraphicDocument } from '../project/domain/shapeGraphic'
import { createEmptyMotionDocument, motionDocumentSchema } from '../project/domain/motion'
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
        {
          id: 'slide-focus',
          type: 'content',
          title: '焦点页',
          layout: 'focus',
          html: '<p>尚未激活的焦点页</p>',
        },
      ],
    }

    const html = buildExportHtml(presentation, assets)

    expect(html).toContain('<title>课件 &lt;安全&gt;</title>')
    expect(html).toContain('document.documentElement.requestFullscreen()')
    expect(html).toContain('data:font/woff2;base64,')
    expect(html).toContain('id="next"')
    expect(html).toContain('id="previous" type="button">上一页')
    expect(html).toContain('html:fullscreen .player-controls{display:none}')
    expect(html).toContain('.player-main>.slide:not(.active){display:none}')
    expect(html).toContain("event.code === 'Space'")
    expect(html).toContain('class="presentation-slide slide layout-canvas layout-content layout-single"')
    expect(html).toContain('class="presentation-slide slide layout-canvas layout-content layout-focus"')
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

    const motionDocument = motionDocumentSchema.parse({
      ...createEmptyMotionDocument(),
      contentPositions: { 'slide-1': { 'source-42': { offsetX: 24, offsetY: -10 } } },
    })
    const html = buildExportHtml(
      presentation,
      assets,
      defaultTheme,
      {},
      [],
      createEmptyShapeGraphicDocument(),
      motionDocument,
    )

    expect(html).toContain('data-markdeck-id="source-42"')
    expect(html).toContain('const contentBlockPositions = {"slide-1":{"source-42":{"offsetX":24,"offsetY":-10}}};')
    expect(html).toContain("block.classList.add('has-content-position')")
    expect(html).toContain("block.style.setProperty('--markdeck-content-offset-x', position.offsetX + '%')")
  })

  it('automatically plays slide motion on entry and returns to the previous page', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const targetId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const presentation: Presentation = {
      metadata: { title: '动效导出', theme: 'classroom', numberedHeadings: false },
      outline: [],
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: '动效导出',
        layout: 'single',
        html: `<p data-markdeck-id="${targetId}">依次显示的内容</p>`,
        contentBlocks: [{
          id: targetId,
          kind: 'paragraph',
          html: '',
          sourceRange: { start: 0, end: 8 },
        }],
      }, {
        id: 'slide-2',
        type: 'content',
        title: '下一页',
        layout: 'single',
        html: '<p>下一页内容</p>',
      }],
    }
    const motionDocument = motionDocumentSchema.parse({
      schemaVersion: 2,
      slides: {
        'slide-1': {
          steps: [
            {
              id: '47d855f2-d0b4-4a34-86af-1f938a2df5bf',
              effect: 'fade-in',
              trigger: 'auto',
              targets: [{ kind: 'content-block', id: targetId }],
              durationMs: 300,
              delayMs: 0,
              easing: 'ease-out',
            },
            {
              id: 'cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8',
              effect: 'rise-in',
              trigger: 'sync',
              targets: [{ kind: 'content-block', id: targetId }],
            },
            {
              id: 'f56a4403-e68b-4ccd-a663-0f5a6d0f7e52',
              effect: 'slide-in',
              trigger: 'click',
              targets: [{ kind: 'content-block', id: targetId }],
            },
            {
              id: 'c710d030-7df9-4e8d-a5b1-e77cf1ab69f5',
              effect: 'emphasis',
              trigger: 'auto',
              targets: [{ kind: 'content-block', id: targetId }],
            },
          ],
          decorations: {
            [targetId]: {
              type: 'rectangle-background',
              colorToken: 'accent',
              opacity: 30,
              offsetX: 0,
              offsetY: 0,
              widthPercent: 100,
              minHeightPercent: 0,
              paddingEm: 0.5,
            },
          },
        },
      },
      contentPositions: {
        'slide-1': {
          [targetId]: { offsetX: 24, offsetY: -10 },
        },
      },
    })

    const html = buildExportHtml(
      presentation,
      assets,
      defaultTheme,
      {},
      [],
      createEmptyShapeGraphicDocument(),
      motionDocument,
    )

    expect(html).toContain('"effect":"fade-in"')
    expect(html).toContain('"keyframes":[{"opacity":0},{"opacity":1}]')
    expect(html).toContain('animation.playbackRate = 1')
    expect(html).toContain("element.classList.add('has-motion-background')")
    expect(html).toContain("block.classList.add('has-content-position')")
    expect(html).toContain('left: calc(var(--markdeck-content-offset-x, 0%) + var(--markdeck-motion-offset-x, 0%))')
    expect(html).toContain('top: calc(var(--markdeck-content-offset-y, 0%) + var(--markdeck-motion-offset-y, 0%))')
    expect(html).toContain("' · 动效 ' + Math.max")

    const blockClasses = new Set<string>()
    const blockStyles = new Map<string, string>()
    const animations: Array<{
      keyframes: Keyframe[]
      playbackRate: number
      plays: number
    }> = []
    const block = {
      dataset: { markdeckId: targetId },
      classList: {
        add: (...classes: string[]) => classes.forEach((className) => blockClasses.add(className)),
      },
      style: {
        setProperty: (name: string, value: string) => blockStyles.set(name, value),
      },
      animate: (keyframes: Keyframe[]) => {
        const animation = {
          keyframes,
          playbackRate: 1,
          plays: 0,
          currentTime: 0,
          pause: () => undefined,
          play() {
            this.plays += 1
          },
          cancel: () => undefined,
          finished: Promise.resolve(),
        }
        animations.push(animation)
        return animation
      },
    }
    const slideClasses = new Set<string>()
    const slide = {
      dataset: { id: 'slide-1' },
      classList: {
        toggle: (className: string, enabled: boolean) => {
          if (enabled) slideClasses.add(className)
          else slideClasses.delete(className)
        },
      },
      querySelectorAll: () => [block],
    }
    const nextSlideClasses = new Set<string>()
    const nextSlide = {
      dataset: { id: 'slide-2' },
      classList: {
        toggle: (className: string, enabled: boolean) => {
          if (enabled) nextSlideClasses.add(className)
          else nextSlideClasses.delete(className)
        },
      },
      querySelectorAll: () => [],
    }
    const controls = new Map<string, {
      disabled: boolean
      textContent: string
      addEventListener: (type: string, handler: () => void) => void
      listeners: Map<string, () => void>
    }>()
    for (const id of ['page-count', 'previous', 'next', 'player-status', 'fullscreen']) {
      const listeners = new Map<string, () => void>()
      controls.set(id, {
        disabled: false,
        textContent: '',
        addEventListener: (type, handler) => listeners.set(type, handler),
        listeners,
      })
    }
    const document = {
      querySelectorAll: (selector: string) => selector === '.slide' ? [slide, nextSlide] : [],
      getElementById: (id: string) => controls.get(id),
      addEventListener: () => undefined,
      documentElement: {},
      body: { style: {} },
    }
    const script = html.match(/<script>\s*([\s\S]*?)\s*<\/script>/)?.[1]
    if (!script) throw new Error('Expected the exported player script.')
    runInNewContext(script, { document })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(blockClasses).toContain('has-motion-background')
    expect(blockStyles.get('--markdeck-motion-background')).toMatch(/^rgba\(/)
    expect(animations).toHaveLength(2)
    expect(animations.every((animation) => animation.plays === 1)).toBe(true)
    expect(controls.get('page-count')?.textContent).toContain('第 1 / 2 页')
    expect(controls.get('page-count')?.textContent).toContain('动效 2 / 4')

    const nextClick = controls.get('next')?.listeners.get('click')
    if (!nextClick) throw new Error('Expected the next-step handler.')
    nextClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(animations).toHaveLength(4)
    expect(animations.every((animation) => animation.plays === 1)).toBe(true)
    expect(controls.get('page-count')?.textContent).toContain('动效 4 / 4')

    nextClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(slideClasses).not.toContain('active')
    expect(nextSlideClasses).toContain('active')
    expect(controls.get('page-count')?.textContent).toContain('第 2 / 2 页')

    const previousClick = controls.get('previous')?.listeners.get('click')
    if (!previousClick) throw new Error('Expected the previous-page handler.')
    previousClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(slideClasses).toContain('active')
    expect(nextSlideClasses).not.toContain('active')
    expect(animations).toHaveLength(6)
    expect(animations.slice(4).every((animation) => animation.plays === 1)).toBe(true)
    expect(controls.get('page-count')?.textContent).toContain('第 1 / 2 页')
    expect(controls.get('page-count')?.textContent).toContain('动效 2 / 4')
  })

  it('exports trigger groups with sync, click, and automatic boundaries', async () => {
    const assetFile = new URL('../../public/generated/export-assets.json', import.meta.url)
    const assets = JSON.parse(await readFile(assetFile, 'utf8'))
    const targetIds = [
      'a4d3e825-2af0-42bc-bec1-a76295a550d1',
      'c57375db-1db2-4c5c-bb6f-4ef41f36e29d',
      'e3857d5e-a71d-4c12-96ba-1db9172ad989',
      '217f7945-bb8b-43f9-8e02-9e55a1c17d79',
    ]
    const presentation: Presentation = {
      metadata: { title: '动效触发分组', theme: 'classroom', numberedHeadings: false },
      outline: [],
      slides: [{
        id: 'slide-1',
        type: 'content',
        title: '动效触发分组',
        layout: 'single',
        html: targetIds.map((id) => `<p data-markdeck-id="${id}">内容</p>`).join(''),
        contentBlocks: targetIds.map((id) => ({
          id,
          kind: 'paragraph',
          html: '',
          sourceRange: { start: 0, end: 1 },
        })),
      }],
    }
    const motionDocument = motionDocumentSchema.parse({
      schemaVersion: 2,
      slides: {
        'slide-1': {
          steps: [
            {
              id: '47d855f2-d0b4-4a34-86af-1f938a2df5bf',
              effect: 'fade-in',
              trigger: 'auto',
              targets: [{ kind: 'content-block', id: targetIds[0] }],
            },
            {
              id: 'cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8',
              effect: 'rise-in',
              trigger: 'sync',
              targets: [{ kind: 'content-block', id: targetIds[1] }],
            },
            {
              id: 'f56a4403-e68b-4ccd-a663-0f5a6d0f7e52',
              effect: 'slide-in',
              trigger: 'click',
              targets: [{ kind: 'content-block', id: targetIds[2] }],
            },
            {
              id: 'c710d030-7df9-4e8d-a5b1-e77cf1ab69f5',
              effect: 'emphasis',
              trigger: 'auto',
              targets: [{ kind: 'content-block', id: targetIds[3] }],
            },
          ],
        },
      },
    })

    const html = buildExportHtml(presentation, assets, defaultTheme, {}, [], undefined, motionDocument)

    expect(html).toContain(
      '"groups":[{"trigger":"auto","stepIndexes":[0,1]},{"trigger":"click","stepIndexes":[2]},{"trigger":"auto","stepIndexes":[3]}]',
    )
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
