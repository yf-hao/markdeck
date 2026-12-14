import { describe, expect, it } from 'vitest'
import { parsePresentation } from './parsePresentation'
import { createDefaultReusableComponent } from '../project/domain/reusableComponent'

describe('parsePresentation front matter', () => {
  it('maps cover subtitle and department from Markdown metadata', async () => {
    const presentation = await parsePresentation(`---
title: Course
subtitle: Chapter One
author: Instructor
department: Computer Science
---

## Topic
`)

    expect(presentation.metadata).toMatchObject({
      title: 'Course',
      subtitle: 'Chapter One',
      author: 'Instructor',
      department: 'Computer Science',
    })
    expect(presentation.slides[0]?.type).toBe('cover')
  })

  it('preserves selected layout variants for individual body pages', async () => {
    const presentation = await parsePresentation(`---
title: Course
---

<!-- slide: layout=content-2 -->
## Section heading

Body content
`)

    expect(presentation.slides.at(-1)).toMatchObject({
      type: 'content',
      title: '1.1 Section heading',
      layout: 'content-2',
    })
  })

  it('uses stable slide anchors and exposes editable source ranges', async () => {
    const slideId = 'eb77668e-8e95-47fb-a688-f5916f91a82b'
    const presentation = await parsePresentation(`---
title: Course
---
<!-- markdeck:slide-id ${slideId} -->
## Section heading

Body content
`)
    const slide = presentation.slides.find((candidate) => candidate.type === 'content')

    expect(slide?.id).toBe(slideId)
    expect(slide?.sourceRange).toBeDefined()
    expect(slide?.html).not.toContain('markdeck:slide-id')
  })

  it('does not assign a section-title anchor to content preceding that title', async () => {
    const titleSlideId = 'eb77668e-8e95-47fb-a688-f5916f91a82b'
    const presentation = await parsePresentation(`---
title: Course
---
## Intro

Content before the next section.

<!-- markdeck:slide-id ${titleSlideId} -->
# Chapter

Body after the section.
`)
    const contentBeforeTitle = presentation.slides.find(
      (slide) => slide.type === 'content' && slide.html.includes('Content before'),
    )
    const titleSlide = presentation.slides.find((slide) => slide.type === 'title')

    expect(contentBeforeTitle?.id).not.toBe(titleSlideId)
    expect(titleSlide?.id).toBe(titleSlideId)
  })

  it('reports duplicate stable slide anchors and keeps the later slide distinct', async () => {
    const slideId = 'eb77668e-8e95-47fb-a688-f5916f91a82b'
    const presentation = await parsePresentation(`---
title: Course
---
<!-- markdeck:slide-id ${slideId} -->
First page.

<!-- slide -->

<!-- markdeck:slide-id ${slideId} -->
Second page.
`)
    const slides = presentation.slides.filter((slide) => slide.type === 'content')

    expect(slides[0]?.id).toBe(slideId)
    expect(slides[1]?.id).not.toBe(slideId)
    expect(presentation.contentIssues?.some((issue) => issue.includes('重复'))).toBe(true)
  })

  it('uses a concise content summary for untitled slide navigation labels', async () => {
    const presentation = await parsePresentation(`---
title: Course
---
无标题页面的第一段正文内容摘要，超过最大显示长度。

<!-- slide -->
---
`)
    const contentSlides = presentation.slides.filter((slide) => slide.type === 'content')

    expect(contentSlides[0]?.title).toBe('第 1 页')
    expect(contentSlides[0]?.navigationTitle).toMatch(/^无标题页面/)
    expect(Array.from(contentSlides[0]?.navigationTitle ?? '')).toHaveLength(19)
    expect(contentSlides[0]?.navigationTitle?.endsWith('…')).toBe(true)
    expect(contentSlides[1]?.navigationTitle).toBe('未命名正文')
  })

  it('shows only first-level headings in the table-of-contents slide and keeps the full outline', async () => {
    const presentation = await parsePresentation(`---
title: Course
---
# First chapter
## First topic
### First subtopic
# Second chapter
## Second topic
`)
    const toc = presentation.slides.find((slide) => slide.type === 'toc')
    const titleSlides = presentation.slides.filter((slide) => slide.type === 'title')

    expect(toc?.html).toContain('First chapter')
    expect(toc?.html).toContain('Second chapter')
    expect(toc?.html).not.toContain('1. First chapter')
    expect(toc?.html).not.toContain('2. Second chapter')
    expect(toc?.html).not.toContain('First topic')
    expect(toc?.html).not.toContain('First subtopic')
    expect(toc?.html).not.toContain('Second topic')
    expect(presentation.outline.map((entry) => entry.depth)).toEqual([1, 2, 3, 1, 2])
    expect(presentation.outline.map((entry) => entry.number)).toEqual(['1', '1.1', '1.1.1', '2', '2.1'])
    expect(titleSlides.map((slide) => slide.title)).toEqual(['1. First chapter', '2. Second chapter'])
    expect(toc?.html).toContain(`data-slide="${titleSlides[0]?.id}"`)
    expect(toc?.html).toContain(`data-slide="${titleSlides[1]?.id}"`)
  })

  it('exposes heading levels as separate bindings and removes them from body HTML', async () => {
    const presentation = await parsePresentation(`---
title: Course
---
# Chapter
## First topic
First body paragraph.
### Detail
Detail body paragraph.
## Second topic
Second body paragraph.
#### Fourth-level heading remains in body
`)
    const titleSlide = presentation.slides.find((slide) => slide.type === 'title')
    const contentSlide = presentation.slides.find((slide) => slide.type === 'content')

    expect(titleSlide?.heading1).toBe('1. Chapter')
    expect(contentSlide).toMatchObject({
      heading1: '1. Chapter',
      heading2: '1.1 First topic\n1.2 Second topic',
      heading3: '1.1.1 Detail',
    })
    expect(contentSlide?.html).toContain('First body paragraph.')
    expect(contentSlide?.html).toContain('Detail body paragraph.')
    expect(contentSlide?.html).toContain('<h4 data-markdeck-id="')
    expect(contentSlide?.html).not.toContain('First topic')
    expect(contentSlide?.html).not.toContain('Detail</')
    expect(contentSlide?.html).not.toContain('Second topic')
  })

  it('tracks chapter progress across title and body slides without relying on heading numbering', async () => {
    const presentation = await parsePresentation(`---
title: Course
numberedHeadings: false
---
# First chapter

## Topic
First section body.

<!-- slide -->
More content in chapter one.

<!-- slide -->
# Second chapter

Second chapter body.
`)
    const titleSlides = presentation.slides.filter((slide) => slide.type === 'title')
    const bodySlides = presentation.slides.filter((slide) => slide.type === 'content')
    const openingSlides = presentation.slides.filter((slide) => slide.type === 'cover' || slide.type === 'toc')

    expect(openingSlides.map((slide) => slide.chapterProgress)).toEqual([
      { totalChapters: 2, currentChapter: 0 },
      { totalChapters: 2, currentChapter: 0 },
    ])
    expect(titleSlides.map((slide) => slide.chapterProgress)).toEqual([
      { totalChapters: 2, currentChapter: 1 },
      { totalChapters: 2, currentChapter: 2 },
    ])
    expect(bodySlides.map((slide) => slide.chapterProgress)).toEqual([
      { totalChapters: 2, currentChapter: 1 },
      { totalChapters: 2, currentChapter: 1 },
      { totalChapters: 2, currentChapter: 2 },
    ])
    expect(titleSlides.map((slide) => slide.title)).toEqual(['First chapter', 'Second chapter'])
  })

  it('applies a reusable list component to the Markdown list and repeats its style', async () => {
    const component = createDefaultReusableComponent('list', 'bullet-list', '圆点列表')
    const presentation = await parsePresentation(`:::component{type="list" id="bullet-list"}
- First item
- Second item
:::`, [component])
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toContain('reusable-component-instance-0')
    expect(html).toContain('First item')
    expect(html).toContain('Second item')
    expect(html).toContain('.reusable-component-instance-0>ul>li')
    expect(presentation.componentIssues).toEqual([])
  })

  it('applies a reusable shape group to arbitrary Markdown content', async () => {
    const component = createDefaultReusableComponent('shape', 'shape-group', '形状组合')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const baseShape = component.shapes[0]
    if (!baseShape || baseShape.type !== 'rectangle') throw new Error('Expected a base rectangle.')
    component.shapes.push({
      ...baseShape,
      id: 'outside',
      x: 120,
      width: 30,
    })
    const presentation = await parsePresentation(`:::component{type="shape" id="shape-group"}
Paragraph content.
:::`, [component])
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toContain('reusable-component-shape')
    expect(html).toContain('reusable-component-overflow')
    expect(html).toContain('Paragraph content.')
    expect(html).toContain('data:image/svg+xml')
    expect(html).toContain('overflow:visible')
    expect(presentation.componentIssues).toEqual([])
  })

  it('wraps block shape component content in the selected text rectangle', async () => {
    const component = createDefaultReusableComponent('shape', 'shape-text-box', '文字承载矩形')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const rectangle = component.shapes[0]
    if (!rectangle || rectangle.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.shapes[0] = { ...rectangle, x: 20, y: 30, width: 40, height: 20 }

    const presentation = await parsePresentation(`:::component{type="shape" id="shape-text-box"}
Paragraph content.
:::`, [component])
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toMatch(
      /<div class="reusable-component-text"><p(?: [^>]*)?>Paragraph content\.<\/p><\/div>/,
    )
    expect(html).toContain(
      '.reusable-component-instance-0>.reusable-component-text{position:absolute;left:20%;top:30%;width:max-content;max-width:40%;height:auto',
    )
    expect(presentation.componentIssues).toEqual([])
  })

  it('keeps block shape component content hidden when no text rectangle is selected', async () => {
    const component = createDefaultReusableComponent('shape', 'shape-no-text', '无文字承载矩形')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    component.textShapeId = null

    const presentation = await parsePresentation(`:::component{type="shape" id="shape-no-text"}
Paragraph content.
:::`, [component])
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toMatch(
      /<div class="reusable-component-text"><p(?: [^>]*)?>Paragraph content\.<\/p><\/div>/,
    )
    expect(html).toContain('.reusable-component-instance-0>.reusable-component-text{display:none}')
    expect(presentation.componentIssues).toEqual([])
  })

  it('applies a reusable shape group to inline selected text', async () => {
    const component = createDefaultReusableComponent('shape', 'inline-shape', '行内形状')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const textShape = component.shapes[0]
    if (!textShape || textShape.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.shapes = [
      { ...textShape, x: 20, y: 80 },
      { ...textShape, id: 'decoration', x: 0, y: 70, width: 40, height: 10 },
    ]
    const presentation = await parsePresentation(
      ':component[selected text]{type="shape" id="inline-shape"}',
      [component],
    )
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toContain(
      '<span class="reusable-component reusable-component-shape reusable-component-instance-0 reusable-component-inline reusable-component-overflow"><span class="reusable-component-text">selected text</span></span>',
    )
    expect(html).toContain(
      '.reusable-component-instance-0>.reusable-component-text{position:relative;display:block;z-index:1;width:fit-content;max-width:100%;height:auto;',
    )
    expect(html).toContain(
      '.reusable-component-instance-0{position:relative;isolation:isolate;display:inline-block;box-sizing:border-box;max-width:100%;overflow:visible;padding:10cqh 0 0 20cqw;',
    )
    expect(html).toContain(
      '.reusable-component-instance-0::before{content:"";position:absolute;left:0cqw;top:0cqh;width:40cqw;height:11cqh;',
    )
    expect(html).toContain(
      '.reusable-component-instance-0::after{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;outline:2px solid var(--theme-accent,#2874e8);outline-offset:3px;opacity:0}',
    )
    expect(html).toContain('data:image/svg+xml')
    expect(presentation.componentIssues).toEqual([])
  })

  it('keeps content visible and reports a missing reusable component', async () => {
    const presentation = await parsePresentation(`:::component{type="list" id="missing"}
- Visible item
:::`)
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toContain('Visible item')
    expect(presentation.componentIssues).toContain('找不到组件“missing”，已使用默认样式。')
  })

  it('alternates table body row styles while preserving Markdown table data', async () => {
    const component = createDefaultReusableComponent('table', 'striped-table', '隔行表格')
    if (component.type !== 'table') throw new Error('Expected a table component.')
    component.bodyRowStyles = [
      { ...component.bodyRowStyles[0], backgroundColor: '#ffffff' },
      { ...component.bodyRowStyles[0], backgroundColor: '#f4f7fb' },
    ]
    const presentation = await parsePresentation(`:::component{type="table" id="striped-table"}
| Name | Role |
| --- | --- |
| Ada | Teacher |
| Lin | Student |
:::`, [component])
    const html = presentation.slides.at(-1)?.html ?? ''

    expect(html).toContain('Ada')
    expect(html).toContain('Student')
    expect(html).toContain('.reusable-component-instance-0>table>tbody>tr:nth-child(even)')
    expect(presentation.componentIssues).toEqual([])
  })

  it('uses unique CSS scopes for component instances on different slides', async () => {
    const first = createDefaultReusableComponent('list', 'first-list', '第一种列表')
    const second = createDefaultReusableComponent('list', 'second-list', '第二种列表')
    const presentation = await parsePresentation(`<!-- slide -->
:::component{type="list" id="first-list"}
- First slide
:::

<!-- slide -->
:::component{type="list" id="second-list"}
- Second slide
:::`, [first, second])

    expect(presentation.slides.at(-1)?.html).toContain('.reusable-component-instance-1>ul>li')
    expect(presentation.slides.at(-2)?.html).toContain('.reusable-component-instance-0>ul>li')
    expect(presentation.componentIssues).toEqual([])
  })

  it('creates content blocks with original Markdown ranges and separates list items', async () => {
    const source = `---
title: Course
---
## Topic

Opening paragraph.

- First item
- Second item

\`\`\`ts
const answer = 42
\`\`\`
`
    const presentation = await parsePresentation(source)
    const slide = presentation.slides.find((item) => item.type === 'content')
    const blocks = slide?.contentBlocks ?? []

    expect(blocks.map((block) => block.kind)).toEqual([
      'paragraph',
      'list-item',
      'list-item',
      'code',
    ])
    for (const block of blocks) {
      expect(source.slice(block.sourceRange.start, block.sourceRange.end)).not.toBe('')
      expect(block.html).not.toBe('')
      expect(slide?.html).toContain(`data-markdeck-id="${block.id}"`)
    }
    expect(blocks.some((block) => source.slice(block.sourceRange.start, block.sourceRange.end).includes('## Topic')))
      .toBe(false)
  })

  it('binds persistent anchors to content blocks and removes comments from rendered HTML', async () => {
    const paragraphId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const listItemId = 'c0c3d522-6e65-47c3-9004-21ba8f03a65a'
    const presentation = await parsePresentation(`---
title: Course
---
<!-- markdeck:element id="${paragraphId}" -->
Paragraph target.

- <!-- markdeck:element id="${listItemId}" --> List target
`)
    const slide = presentation.slides.find((item) => item.type === 'content')

    expect(slide?.contentBlocks?.map(({ id, sourceAnchor }) => ({ id, sourceAnchor }))).toEqual([
      { id: paragraphId, sourceAnchor: paragraphId },
      { id: listItemId, sourceAnchor: listItemId },
    ])
    expect(slide?.html).toContain(`data-markdeck-id="${paragraphId}"`)
    expect(slide?.html).toContain(`data-markdeck-id="${listItemId}"`)
    expect(slide?.html).not.toContain('markdeck:element')
    expect(presentation.contentIssues).toEqual([])
  })

  it('reports repeated content anchor IDs without binding either occurrence', async () => {
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const presentation = await parsePresentation(`<!-- markdeck:element id="${id}" -->
First paragraph.

<!-- markdeck:element id="${id}" -->
Second paragraph.
`)
    const blocks = presentation.slides.find((item) => item.type === 'content')?.contentBlocks ?? []

    expect(blocks.every((block) => block.sourceAnchor === undefined)).toBe(true)
    expect(presentation.contentIssues).toContain(`内容锚点“${id}”重复，相关动效目标未绑定。`)
  })
})
