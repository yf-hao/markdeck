import type { Slide } from '../../core/model'
import type { MotionDecoration, MotionStep } from '../../project/domain/motion'
import { createWaapiMotionEngine } from './waapiMotionEngine'
import type { MotionEngine, MotionPlayback } from './motionEngine'

export interface SlideMotionPlayback {
  playStep(index: number): Promise<void>
  playSteps(indexes: readonly number[]): Promise<void>
  reverseStep(index: number): Promise<void>
  playThrough(index: number): Promise<void>
  cancel(): void
}

function isEnteringEffect(step: MotionStep): boolean {
  return step.effect !== 'emphasis'
}

export function validateMotionTargets(
  slide: Slide,
  steps: readonly MotionStep[],
  decorations: Readonly<Record<string, MotionDecoration>> = {},
): void {
  const contentBlockIds = new Set(slide.contentBlocks?.map((block) => block.id) ?? [])
  for (const id of Object.keys(decorations)) {
    if (!contentBlockIds.has(id)) {
      throw new Error(`矩形背景目标“${id}”不存在于当前幻灯片。`)
    }
  }
  for (const step of steps) {
    for (const target of step.targets) {
      if (target.kind === 'layout-binding') {
        throw new Error(`暂不支持布局绑定动效目标“${target.id}”。`)
      }
      if (!contentBlockIds.has(target.id)) {
        throw new Error(`动效目标“${target.id}”不存在于当前幻灯片。`)
      }
    }
  }
}

export function prepareSlideMotionPlayback(
  root: ParentNode,
  steps: readonly MotionStep[],
  engine: MotionEngine = createWaapiMotionEngine(),
): SlideMotionPlayback {
  const elementsById = new Map<string, HTMLElement>()
  for (const element of root.querySelectorAll<HTMLElement>('[data-markdeck-id]')) {
    const id = element.dataset.markdeckId
    if (id) elementsById.set(id, element)
  }

  const targetsByStep = steps.map((step) => step.targets.map((target) => {
    if (target.kind === 'layout-binding') {
      throw new Error(`暂不支持布局绑定动效目标“${target.id}”。`)
    }
    const element = elementsById.get(target.id)
    if (!element) throw new Error(`无法在当前幻灯片中找到动效目标“${target.id}”。`)
    return { id: target.id, element }
  }))

  const firstTargetStep = new Map<string, number>()
  steps.forEach((step, index) => {
    for (const target of step.targets) {
      if (!firstTargetStep.has(target.id)) firstTargetStep.set(target.id, index)
    }
  })

  const entryPlaybacks = new Map<number, MotionPlayback[]>()
  const activePlaybacks = new Set<MotionPlayback>()
  try {
    steps.forEach((step, index) => {
      if (!isEnteringEffect(step)) return
      const handles: MotionPlayback[] = []
      for (const target of targetsByStep[index] ?? []) {
        if (firstTargetStep.get(target.id) !== index) continue
        const handle = engine.prepare(step, [target.element])
        handles.push(handle)
        activePlaybacks.add(handle)
      }
      if (handles.length > 0) entryPlaybacks.set(index, handles)
    })
  } catch (error) {
    activePlaybacks.forEach((playback) => playback.cancel())
    throw error
  }

  const runStep = async (index: number, direction: 1 | -1): Promise<void> => {
    const step = steps[index]
    const stepTargets = targetsByStep[index]
    if (!step || !stepTargets) throw new Error(`动效步骤 ${index + 1} 不存在。`)

    const entryHandles = entryPlaybacks.get(index) ?? []
    const entryTargetIds = new Set(
      isEnteringEffect(step)
        ? stepTargets
          .filter((target) => firstTargetStep.get(target.id) === index)
          .map((target) => target.id)
        : [],
    )
    const transientHandles: MotionPlayback[] = []
    try {
      for (const target of stepTargets) {
        if (entryTargetIds.has(target.id)) continue
        const handle = engine.prepare(step, [target.element])
        transientHandles.push(handle)
        activePlaybacks.add(handle)
      }
      await Promise.all(
        [...entryHandles, ...transientHandles].map((playback) =>
          direction === 1 ? playback.play() : playback.reverse(),
        ),
      )
    } finally {
      transientHandles.forEach((playback) => {
        playback.cancel()
        activePlaybacks.delete(playback)
      })
    }
  }

  return {
    playStep: (index) => runStep(index, 1),
    async playSteps(indexes) {
      await Promise.all(indexes.map((index) => runStep(index, 1)))
    },
    reverseStep: (index) => runStep(index, -1),
    async playThrough(index) {
      for (let stepIndex = 0; stepIndex <= index; stepIndex += 1) {
        await runStep(stepIndex, 1)
      }
    },
    cancel() {
      activePlaybacks.forEach((playback) => playback.cancel())
      activePlaybacks.clear()
    },
  }
}
