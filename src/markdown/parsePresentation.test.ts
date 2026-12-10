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
      title: 'Section heading',
      layout: 'content-2',
    })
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
