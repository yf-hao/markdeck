import { describe, expect, it } from 'vitest'
import {
  createEmptyShapeGraphicDocument,
  isShapeComponentReferenced,
  parseShapeGraphicDocument,
  serializeShapeGraphicDocument,
  shapeGraphicDocumentSchema,
} from './shapeGraphic'

const componentId = 'shape-library-id'
const instance = {
  id: 'eb77668e-8e95-47fb-a688-f5916f91a82b',
  componentId,
  x: 10,
  y: 20,
  width: 40,
  height: 30,
  zIndex: 2,
  textBindings: [{ shapeId: 'shape-1', text: 'Page-specific label' }],
}

describe('shape graphic document', () => {
  it('round-trips page-owned instances that refer to shared component definitions', () => {
    const document = shapeGraphicDocumentSchema.parse({
      schemaVersion: 1,
      slides: { 'slide-uuid': { instances: [instance] } },
    })

    expect(parseShapeGraphicDocument(serializeShapeGraphicDocument(document))).toEqual(document)
    expect(isShapeComponentReferenced(document, componentId)).toBe(true)
    expect(isShapeComponentReferenced(document, 'another-component')).toBe(false)
  })

  it('creates an empty versioned document', () => {
    expect(shapeGraphicDocumentSchema.parse(createEmptyShapeGraphicDocument())).toEqual({
      schemaVersion: 1,
      slides: {},
    })
  })

  it('rejects invalid bounds, duplicate text bindings, and duplicate instance ids', () => {
    expect(shapeGraphicDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        first: { instances: [{ ...instance, x: 80 }] },
      },
    }).success).toBe(false)

    expect(shapeGraphicDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        first: {
          instances: [{
            ...instance,
            textBindings: [
              { shapeId: 'shape-1', text: 'one' },
              { shapeId: 'shape-1', text: 'two' },
            ],
          }],
        },
      },
    }).success).toBe(false)

    expect(shapeGraphicDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        first: { instances: [instance] },
        second: { instances: [instance] },
      },
    }).success).toBe(false)
  })
})
