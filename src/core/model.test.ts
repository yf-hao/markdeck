import { describe, expect, it } from 'vitest'
import { parsePresentation } from '../markdown/parsePresentation'

describe('parsePresentation', () => {
  it('creates cover, nested outline, and content slides from Markdown', async () => {
    const presentation = await parsePresentation(`---
title: 植物与光合作用
author: 张老师
---
<!-- slide: layout=single -->
# 第一章：植物
## 光合作用
正文内容。

<!-- slide: layout=two-column -->
### 过程
植物利用阳光。
`)

    expect(presentation.slides.map((slide) => slide.type)).toEqual([
      'cover',
      'toc',
      'title',
      'content',
      'content',
    ])
    expect(presentation.outline.map((entry) => [entry.title, entry.depth])).toEqual([
      ['第一章：植物', 1],
      ['光合作用', 2],
      ['过程', 3],
    ])
    expect(presentation.outline.map((entry) => entry.number)).toEqual(['1', '1.1', '1.1.1'])
    expect(presentation.outline[0]?.slideId).toBe('section-title-1')
    expect(presentation.slides[2]).toMatchObject({
      type: 'title',
      title: '1. 第一章：植物',
      layout: 'title',
    })
    expect(presentation.slides[4]?.layout).toBe('two-column')
    expect(presentation.slides.find((slide) => slide.type === 'content')?.html)
      .toContain('>正文内容。</p>')
    expect(presentation.slides[3]).toMatchObject({ heading2: '1.1 光合作用' })
    expect(presentation.slides[4]).toMatchObject({ heading3: '1.1.1 过程' })
    expect(presentation.slides[1]?.html).toContain('第一章：植物')
    expect(presentation.slides[1]?.html).not.toContain('1. 第一章：植物')
  })

  it('creates a title slide for each top-level heading and maps nested headings to section content', async () => {
    const presentation = await parsePresentation(`# 第一章

章节介绍。

## 第一节
第一节内容。

# 第二章

第二章介绍。
`)

    expect(presentation.slides.map((slide) => [slide.type, slide.title])).toEqual([
      ['toc', '目录'],
      ['title', '1. 第一章'],
      ['content', '1.1 第一节'],
      ['title', '2. 第二章'],
      ['content', '第二章'],
    ])
    expect(presentation.outline.map((entry) => [entry.title, entry.depth, entry.slideId, entry.number])).toEqual([
      ['第一章', 1, 'section-title-1', '1'],
      ['第一节', 2, 'slide-1', '1.1'],
      ['第二章', 1, 'section-title-2', '2'],
    ])
    expect(presentation.slides[1]?.html).toBe('')
    expect(presentation.slides[2]?.html).not.toContain('<h1>')
    expect(presentation.slides[2]?.html).toContain('章节介绍。')
    expect(presentation.slides[3]?.html).toBe('')
    expect(presentation.slides[4]?.html).toContain('第二章介绍。')
  })

  it('does not add an empty content slide when a top-level heading has no body', async () => {
    const presentation = await parsePresentation('# 课程总结')

    expect(presentation.slides.map((slide) => slide.type)).toEqual(['toc', 'title'])
    expect(presentation.slides[1]?.title).toBe('1. 课程总结')
  })

  it('disables heading numbers with Front Matter while preserving heading text and links', async () => {
    const presentation = await parsePresentation(`---
numberedHeadings: false
---
# 概述

## 背景
`)

    expect(presentation.metadata.numberedHeadings).toBe(false)
    expect(presentation.slides[1]?.title).toBe('概述')
    expect(presentation.outline.map((entry) => entry.title)).toEqual(['概述', '背景'])
    expect(presentation.slides.find((slide) => slide.type === 'toc')?.html)
      .not.toContain('1. 概述')
    expect(presentation.outline.every((entry) => entry.number === undefined)).toBe(true)
  })

  it('renders math and escapes raw HTML by default', async () => {
    const presentation = await parsePresentation(`---
title: 公式
---
公式 $x^2$。

<script>alert(1)</script>
`)

    const contentSlide = presentation.slides.find((slide) => slide.type === 'content')
    expect(contentSlide?.html).toContain('katex')
    expect(contentSlide?.html).not.toContain('<script>')
  })

  it('escapes Markdown heading text inserted into generated table of contents', async () => {
    const presentation = await parsePresentation(`---
title: 安全性
---
# <img src=x onerror=alert(1)>
`)

    const tocSlide = presentation.slides.find((slide) => slide.type === 'toc')
    expect(tocSlide?.html).toContain('&lt;img')
    expect(tocSlide?.html).not.toContain('<img')
  })

  it('rejects malformed front matter instead of silently falling back', async () => {
    await expect(parsePresentation('---\ntitle: [broken\n---\nbody')).rejects.toThrow()
  })
})
