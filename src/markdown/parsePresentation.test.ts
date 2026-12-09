import { describe, expect, it } from 'vitest'
import { parsePresentation } from './parsePresentation'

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
})
