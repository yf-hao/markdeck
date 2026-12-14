import { describe, expect, it } from 'vitest'
import { motionDocumentSchema } from '../domain/motion'
import { readBrowserMotionDraft, saveBrowserMotionDraft } from './browserMotionDraft'

describe('browser motion draft', () => {
  it('restores saved motion steps from local storage', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    }
    const document = motionDocumentSchema.parse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [{
            id: '47d855f2-d0b4-4a34-86af-1f938a2df5bf',
            effect: 'fade-in',
            targets: [{
              kind: 'content-block',
              id: 'a4d3e825-2af0-42bc-bec1-a76295a550d1',
            }],
          }],
        },
      },
    })

    saveBrowserMotionDraft(storage, document)

    expect(readBrowserMotionDraft(storage)).toEqual(document)
  })

  it('starts with an empty motion document when no draft exists', () => {
    expect(readBrowserMotionDraft({ getItem: () => null })).toEqual({
      schemaVersion: 2,
      slides: {},
      contentPositions: {},
    })
  })
})
