import { describe, expect, it, vi } from 'vitest'
import type { Slide } from '../../core/model'
import { motionStepSchema, type MotionStep } from '../../project/domain/motion'
import type { MotionEngine, MotionPlayback } from './motionEngine'
import {
  prepareSlideMotionPlayback,
  validateMotionTargets,
} from './slideMotionPlayback'

const firstTargetId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
const secondTargetId = 'c57375db-1db2-4c5c-bb6f-4ef41f36e29d'

function createStep(
  id: string,
  effect: MotionStep['effect'],
  targetIds: string[],
): MotionStep {
  return motionStepSchema.parse({
    id,
    effect,
    targets: targetIds.map((targetId) => ({ kind: 'content-block', id: targetId })),
  })
}

function createSlide(targetIds: string[]): Slide {
  return {
    id: 'slide-1',
    type: 'content',
    title: '当前页',
    layout: 'content',
    html: '',
    contentBlocks: targetIds.map((id) => ({
      id,
      kind: 'paragraph',
      html: '',
      sourceRange: { start: 0, end: 1 },
    })),
  }
}

function createFakeEngine() {
  const handles: Array<MotionPlayback & { play: ReturnType<typeof vi.fn>; reverse: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }> = []
  const engine: MotionEngine = {
    prepare: vi.fn(() => {
      const handle = {
        play: vi.fn(async () => undefined),
        reverse: vi.fn(async () => undefined),
        cancel: vi.fn(),
      }
      handles.push(handle)
      return handle
    }),
  }
  return { engine, handles }
}

function createRoot(ids: string[]): ParentNode {
  const elements = ids.map((id) => ({ dataset: { markdeckId: id } }) as unknown as HTMLElement)
  return {
    querySelectorAll: () => elements,
  } as unknown as ParentNode
}

describe('slide motion playback', () => {
  it('prepares entry states, plays steps in order, and reverses the current step', async () => {
    const steps = [
      createStep('47d855f2-d0b4-4a34-86af-1f938a2df5bf', 'fade-in', [firstTargetId]),
      createStep('cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8', 'emphasis', [firstTargetId]),
      createStep('f56a4403-e68b-4ccd-a663-0f5a6d0f7e52', 'rise-in', [secondTargetId]),
    ]
    const { engine, handles } = createFakeEngine()
    const playback = prepareSlideMotionPlayback(createRoot([firstTargetId, secondTargetId]), steps, engine)

    expect(engine.prepare).toHaveBeenCalledTimes(2)
    await playback.playStep(0)
    expect(handles[0]?.play).toHaveBeenCalledOnce()

    await playback.playStep(1)
    expect(engine.prepare).toHaveBeenCalledTimes(3)
    expect(handles[2]?.play).toHaveBeenCalledOnce()
    expect(handles[2]?.cancel).toHaveBeenCalledOnce()

    await playback.reverseStep(1)
    expect(handles[3]?.reverse).toHaveBeenCalledOnce()
    expect(handles[3]?.cancel).toHaveBeenCalledOnce()

    await playback.reverseStep(0)
    expect(handles[0]?.reverse).toHaveBeenCalledOnce()
    playback.cancel()
    expect(handles[0]?.cancel).toHaveBeenCalledOnce()
  })

  it('replays completed steps when restoring a page position', async () => {
    const steps = [
      createStep('47d855f2-d0b4-4a34-86af-1f938a2df5bf', 'fade-in', [firstTargetId]),
      createStep('cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8', 'emphasis', [firstTargetId]),
    ]
    const { engine, handles } = createFakeEngine()
    const playback = prepareSlideMotionPlayback(createRoot([firstTargetId]), steps, engine)

    await playback.playThrough(1)

    expect(handles[0]?.play).toHaveBeenCalledOnce()
    expect(engine.prepare).toHaveBeenCalledTimes(2)
    expect(handles[1]?.play).toHaveBeenCalledOnce()
    expect(handles[1]?.cancel).toHaveBeenCalledOnce()
  })

  it('starts every step in a synchronized group at the same time', async () => {
    const steps = [
      createStep('47d855f2-d0b4-4a34-86af-1f938a2df5bf', 'fade-in', [firstTargetId]),
      motionStepSchema.parse({
        id: 'cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8',
        effect: 'rise-in',
        trigger: 'sync',
        targets: [{ kind: 'content-block', id: secondTargetId }],
      }),
    ]
    const { engine, handles } = createFakeEngine()
    const playback = prepareSlideMotionPlayback(
      createRoot([firstTargetId, secondTargetId]),
      steps,
      engine,
    )

    await playback.playSteps([0, 1])

    expect(handles[0]?.play).toHaveBeenCalledOnce()
    expect(handles[1]?.play).toHaveBeenCalledOnce()
  })

  it('reports missing blocks and unsupported layout bindings before playback', () => {
    const slide = createSlide([firstTargetId])
    const missingTarget = createStep(
      '47d855f2-d0b4-4a34-86af-1f938a2df5bf',
      'fade-in',
      [secondTargetId],
    )
    const layoutTarget = motionStepSchema.parse({
      id: 'cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8',
      effect: 'fade-in',
      targets: [{ kind: 'layout-binding', id: 'slide.body' }],
    })

    expect(() => validateMotionTargets(slide, [missingTarget]))
      .toThrow(`动效目标“${secondTargetId}”不存在于当前幻灯片。`)
    expect(() => validateMotionTargets(slide, [layoutTarget]))
      .toThrow('暂不支持布局绑定动效目标“slide.body”')
    expect(() => validateMotionTargets(slide, [], {
      [secondTargetId]: {
        type: 'rectangle-background',
        colorToken: 'accent',
        opacity: 16,
        offsetX: 0,
        offsetY: 0,
        widthPercent: 100,
        minHeightPercent: 0,
        paddingEm: 0.5,
      },
    })).toThrow(`矩形背景目标“${secondTargetId}”不存在于当前幻灯片。`)
  })

  it('resolves every target before creating any animation', () => {
    const firstStep = createStep(
      '47d855f2-d0b4-4a34-86af-1f938a2df5bf',
      'fade-in',
      [firstTargetId],
    )
    const missingStep = createStep(
      'cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8',
      'rise-in',
      [secondTargetId],
    )
    const { engine, handles } = createFakeEngine()

    expect(() => prepareSlideMotionPlayback(createRoot([firstTargetId]), [firstStep, missingStep], engine))
      .toThrow(`无法在当前幻灯片中找到动效目标“${secondTargetId}”。`)
    expect(engine.prepare).not.toHaveBeenCalled()
    expect(handles).toHaveLength(0)
  })
})
