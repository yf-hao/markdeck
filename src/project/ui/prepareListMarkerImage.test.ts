import { describe, expect, it } from 'vitest'
import { normalizeSvgMarkup } from './prepareListMarkerImage'

describe('normalizeSvgMarkup', () => {
  it('removes external SVG doctypes before sanitizing', () => {
    const source = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>'

    expect(normalizeSvgMarkup(source)).toBe('<svg/>')
  })

  it('removes internal entity declarations and references as well as other doctypes', () => {
    expect(normalizeSvgMarkup('<!DOCTYPE svg [<!ENTITY custom "value">]><svg>&custom; &amp;</svg>'))
      .toBe('<svg> &amp;</svg>')
    expect(normalizeSvgMarkup('<!DOCTYPE html><svg/>')).toBe('<svg/>')
  })
})
