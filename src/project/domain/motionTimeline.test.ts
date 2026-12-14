import { describe, expect, it } from 'vitest'
import { motionStepSchema, type MotionStep } from './motion'
import {
  buildMotionPlaybackGroups,
  findNextMotionPlaybackGroup,
  getAutomaticMotionPlaybackGroups,
} from './motionTimeline'

function step(id: string, trigger: MotionStep['trigger']): MotionStep {
  return motionStepSchema.parse({
    id,
    effect: 'fade-in',
    targets: [{ kind: 'content-block', id: 'a4d3e825-2af0-42bc-bec1-a76295a550d1' }],
    trigger,
  })
}

describe('motion playback timeline', () => {
  it('groups sync steps with their predecessor and preserves click/auto boundaries', () => {
    const groups = buildMotionPlaybackGroups([
      step('47d855f2-d0b4-4a34-86af-1f938a2df5bf', 'auto'),
      step('cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8', 'sync'),
      step('f56a4403-e68b-4ccd-a663-0f5a6d0f7e52', 'click'),
      step('c710d030-7df9-4e8d-a5b1-e77cf1ab69f5', 'sync'),
      step('9d9a25dd-a32f-42c5-a228-b833acbace35', 'auto'),
    ])

    expect(groups).toEqual([
      { trigger: 'auto', stepIndexes: [0, 1] },
      { trigger: 'click', stepIndexes: [2, 3] },
      { trigger: 'auto', stepIndexes: [4] },
    ])
    expect(findNextMotionPlaybackGroup(groups, 1)).toEqual(groups[1])
    expect(getAutomaticMotionPlaybackGroups(groups, -1)).toEqual([groups[0]])
    expect(getAutomaticMotionPlaybackGroups(groups, 3)).toEqual([groups[2]])
  })

  it('treats a leading sync step as an automatic first group', () => {
    expect(buildMotionPlaybackGroups([
      step('47d855f2-d0b4-4a34-86af-1f938a2df5bf', 'sync'),
    ])).toEqual([{ trigger: 'auto', stepIndexes: [0] }])
  })
})
