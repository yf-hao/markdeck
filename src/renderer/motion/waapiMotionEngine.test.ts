import { describe, expect, it, vi } from 'vitest'
import { motionStepSchema, type MotionStep } from '../../project/domain/motion'
import { createWaapiMotionEngine, getWaapiKeyframes } from './waapiMotionEngine'

const targetId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
const stepId = '47d855f2-d0b4-4a34-86af-1f938a2df5bf'

function createStep(overrides: Record<string, unknown> = {}): MotionStep {
  return motionStepSchema.parse({
    id: stepId,
    targets: [{ kind: 'content-block', id: targetId }],
    effect: 'slide-in',
    ...overrides,
  })
}

function createFakeTarget() {
  const animation = {
    pause: vi.fn(),
    play: vi.fn(),
    cancel: vi.fn(),
    finished: Promise.resolve(),
    currentTime: null as number | null,
    playbackRate: 1,
  } as unknown as Animation
  const animate = vi.fn(() => animation)
  return {
    animation,
    target: { animate } as unknown as HTMLElement,
    animate,
  }
}

describe('WAAPI motion engine', () => {
  it('provides keyframes for every built-in effect', () => {
    expect(getWaapiKeyframes(createStep({ effect: 'fade-in' }))).toEqual([
      { opacity: 0 },
      { opacity: 1 },
    ])
    expect(getWaapiKeyframes(createStep({ effect: 'rise-in' }))).toEqual([
      { opacity: 0, translate: '0px 24px' },
      { opacity: 1, translate: '0px 0px' },
    ])
    expect(getWaapiKeyframes(createStep({ effect: 'emphasis' }))).toEqual([
      { scale: '1' },
      { scale: '1.06' },
      { scale: '1' },
    ])
  })

  it('maps slide directions to keyframes', () => {
    expect(getWaapiKeyframes(createStep({ direction: 'left' }))).toEqual([
      { opacity: 0, translate: '-32px 0px' },
      { opacity: 1, translate: '0px 0px' },
    ])
    expect(getWaapiKeyframes(createStep({ direction: 'down' }))).toEqual([
      { opacity: 0, translate: '0px 32px' },
      { opacity: 1, translate: '0px 0px' },
    ])
  })

  it('prepares all step targets paused and plays them together', async () => {
    const first = createFakeTarget()
    const second = createFakeTarget()
    const step = createStep({
      durationMs: 700,
      delayMs: 120,
      easing: 'ease-in',
    })

    const playback = createWaapiMotionEngine().prepare(step, [first.target, second.target])

    expect(first.animate).toHaveBeenCalledWith(
      getWaapiKeyframes(step),
      { duration: 700, delay: 120, easing: 'ease-in', fill: 'both' },
    )
    expect(first.animation.pause).toHaveBeenCalledOnce()
    expect(first.animation.currentTime).toBe(0)
    await playback.play()
    expect(first.animation.currentTime).toBe(0)
    expect(first.animation.playbackRate).toBe(1)
    expect(first.animation.play).toHaveBeenCalledOnce()
    expect(second.animation.play).toHaveBeenCalledOnce()
  })

  it('can reverse a step and cancel its visual effect', async () => {
    const fake = createFakeTarget()
    const playback = createWaapiMotionEngine().prepare(
      createStep({ durationMs: 500, delayMs: 80 }),
      [fake.target],
    )

    await playback.reverse()
    expect(fake.animation.currentTime).toBe(580)
    expect(fake.animation.playbackRate).toBe(-1)
    playback.cancel()
    expect(fake.animation.cancel).toHaveBeenCalledOnce()
  })

  it('rejects steps with no resolved targets', () => {
    expect(() => createWaapiMotionEngine().prepare(createStep(), []))
      .toThrow('没有可执行的目标')
  })
})
