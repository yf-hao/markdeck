import { describe, expect, it } from 'vitest'
import { motionDocumentSchema } from '../domain/motion'
import {
  removeMotionStep,
  updateMotionStepEffect,
  updateMotionStepTrigger,
} from './motionUseCases'

const firstStepId = '47d855f2-d0b4-4a34-86af-1f938a2df5bf'
const secondStepId = 'cb0d4439-8e84-4c90-9ed5-d3d2c6306ef8'
const targetId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'

function document() {
  return motionDocumentSchema.parse({
    schemaVersion: 2,
    slides: {
      'slide-1': {
        steps: [
          {
            id: firstStepId,
            effect: 'fade-in',
            trigger: 'auto',
            targets: [{ kind: 'content-block', id: targetId }],
          },
          {
            id: secondStepId,
            effect: 'rise-in',
            trigger: 'click',
            targets: [{ kind: 'content-block', id: targetId }],
          },
        ],
      },
    },
  })
}

describe('motion step use cases', () => {
  it('changes only the selected step effect while preserving its other settings', () => {
    const current = document()
    const currentSteps = current.slides['slide-1']!.steps
    const updated = updateMotionStepEffect(current, 'slide-1', secondStepId, 'emphasis')
    const updatedSteps = updated.slides['slide-1']!.steps

    expect(updatedSteps[0]).toEqual(currentSteps[0])
    expect(updatedSteps[1]).toEqual({ ...currentSteps[1], effect: 'emphasis' })
    expect(currentSteps[1]?.effect).toBe('rise-in')
  })

  it('removes slide-in direction when switching to an effect that does not use it', () => {
    const current = motionDocumentSchema.parse({
      schemaVersion: 2,
      slides: {
        'slide-1': {
          steps: [
            {
              id: firstStepId,
              effect: 'fade-in',
              trigger: 'auto',
              targets: [{ kind: 'content-block', id: targetId }],
            },
            {
              id: secondStepId,
              effect: 'slide-in',
              direction: 'left',
              trigger: 'click',
              targets: [{ kind: 'content-block', id: targetId }],
            },
          ],
        },
      },
    })
    const updated = updateMotionStepEffect(current, 'slide-1', secondStepId, 'fade-in')
    const updatedStep = updated.slides['slide-1']?.steps[1]

    expect(updatedStep?.effect).toBe('fade-in')
    expect(updatedStep).not.toHaveProperty('direction')
  })

  it('updates one step trigger and rejects sync on the first step', () => {
    const current = document()
    const updated = updateMotionStepTrigger(current, 'slide-1', secondStepId, 'sync')

    expect(updated.slides['slide-1']?.steps.map((step) => step.trigger)).toEqual(['auto', 'sync'])
    expect(current.slides['slide-1']?.steps[1]?.trigger).toBe('click')
    expect(() => updateMotionStepTrigger(current, 'slide-1', firstStepId, 'sync'))
      .toThrow('第一步没有可同步的前序步骤')
  })

  it('changes a newly promoted first sync step to auto when its predecessor is deleted', () => {
    const current = document()
    const synchronized = updateMotionStepTrigger(current, 'slide-1', secondStepId, 'sync')
    const updated = removeMotionStep(synchronized, 'slide-1', firstStepId)

    expect(updated.slides['slide-1']?.steps.map((step) => step.trigger)).toEqual(['auto'])
  })

  it('migrates missing motion triggers using first-auto and later-click defaults', () => {
    const migrated = motionDocumentSchema.parse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [
            {
              id: firstStepId,
              effect: 'fade-in',
              trigger: 'click',
              targets: [{ kind: 'content-block', id: targetId }],
            },
            {
              id: secondStepId,
              effect: 'rise-in',
              trigger: 'click',
              targets: [{ kind: 'content-block', id: targetId }],
            },
          ],
        },
      },
    })

    expect(migrated.schemaVersion).toBe(2)
    expect(migrated.slides['slide-1']?.steps.map((step) => step.trigger)).toEqual(['auto', 'click'])
  })
})
