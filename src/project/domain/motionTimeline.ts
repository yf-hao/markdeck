import type { MotionStep } from './motion'

export interface MotionPlaybackGroup {
  trigger: 'auto' | 'click'
  stepIndexes: number[]
}

export function buildMotionPlaybackGroups(
  steps: readonly MotionStep[],
): MotionPlaybackGroup[] {
  const groups: MotionPlaybackGroup[] = []
  for (const [index, step] of steps.entries()) {
    if (step.trigger === 'sync') {
      const previousGroup = groups.at(-1)
      if (!previousGroup) {
        throw new Error('第一步没有可同步的前序步骤。')
      }
      previousGroup.stepIndexes.push(index)
      continue
    }
    groups.push({ trigger: step.trigger, stepIndexes: [index] })
  }
  return groups
}

export function findNextMotionPlaybackGroup(
  groups: readonly MotionPlaybackGroup[],
  completedStepIndex: number,
): MotionPlaybackGroup | undefined {
  return groups.find((group) => (
    group.stepIndexes[group.stepIndexes.length - 1]! > completedStepIndex
  ))
}

export function getAutomaticMotionPlaybackGroups(
  groups: readonly MotionPlaybackGroup[],
  completedStepIndex: number,
): MotionPlaybackGroup[] {
  const automaticGroups: MotionPlaybackGroup[] = []
  let nextGroup = findNextMotionPlaybackGroup(groups, completedStepIndex)
  while (nextGroup?.trigger === 'auto') {
    automaticGroups.push(nextGroup)
    const lastStepIndex = nextGroup.stepIndexes[nextGroup.stepIndexes.length - 1]!
    nextGroup = findNextMotionPlaybackGroup(groups, lastStepIndex)
  }
  return automaticGroups
}
