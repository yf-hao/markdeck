import { describe, expect, it } from 'vitest'
import { getBackgroundImageStyle } from './backgroundImageStyle'

describe('background image style', () => {
  it('keeps legacy images centered and covered by default', () => {
    expect(getBackgroundImageStyle({})).toEqual({
      backgroundPosition: '50% 50%',
      backgroundRepeat: 'no-repeat',
      backgroundSize: 'cover',
    })
  })

  it.each([
    ['cover', 'cover'],
    ['contain', 'contain'],
    ['horizontal', '100% auto'],
    ['vertical', 'auto 100%'],
    ['stretch', '100% 100%'],
    ['original', 'auto'],
    ['custom', '180% auto'],
  ] as const)('uses the %s fill mode', (backgroundFit, backgroundSize) => {
    expect(getBackgroundImageStyle({ backgroundFit, backgroundScale: 180 }).backgroundSize)
      .toBe(backgroundSize)
  })

  it('applies independent horizontal and vertical positions', () => {
    expect(getBackgroundImageStyle({
      backgroundPositionX: 25,
      backgroundPositionY: 75,
    }).backgroundPosition).toBe('25% 75%')
  })
})
