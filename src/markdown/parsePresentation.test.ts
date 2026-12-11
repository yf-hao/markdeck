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
    expect(contentSlide?.html).toContain('<h4>')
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
})
