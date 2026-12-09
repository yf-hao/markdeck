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
      'content',
      'content',
    ])
    expect(presentation.outline.map((entry) => [entry.title, entry.depth])).toEqual([
      ['第一章：植物', 1],
      ['光合作用', 2],
      ['过程', 3],
    ])
    expect(presentation.slides[3]?.layout).toBe('two-column')
    expect(presentation.slides[2]?.html).toContain('<p>正文内容。</p>')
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
