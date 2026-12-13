import { describe, expect, it } from 'vitest'
import { getSlideAnchorId, hasSlideAnchorNear, insertSlideAnchor } from './slideAnchors'

const slideId = 'eb77668e-8e95-47fb-a688-f5916f91a82b'

describe('Markdown slide anchors', () => {
  it('inserts a stable ID at the slide source position and reuses an existing anchor', () => {
    const source = '## Topic\n\nBody'
    const anchored = insertSlideAnchor(source, 0, slideId)

    expect(getSlideAnchorId(anchored)).toBe(slideId)
    expect(hasSlideAnchorNear(anchored, 0, slideId)).toBe(true)
    expect(insertSlideAnchor(anchored, 0, slideId)).toBe(anchored)
  })

  it('preserves CRLF line endings and recognizes whitespace around an existing anchor', () => {
    const source = `<!-- markdeck:slide-id   ${slideId} -->\r\n## Topic\r\n`

    expect(hasSlideAnchorNear(source, 0, slideId)).toBe(true)
    expect(insertSlideAnchor(source, 0, slideId)).toBe(source)
    expect(insertSlideAnchor('## Topic\r\n', 0, slideId)).toBe(
      `<!-- markdeck:slide-id ${slideId} -->\r\n## Topic\r\n`,
    )
  })

  it('rejects malformed IDs instead of writing an invalid source anchor', () => {
    expect(() => insertSlideAnchor('content', 0, 'not-an-uuid')).toThrow('锚点 ID')
  })
})
