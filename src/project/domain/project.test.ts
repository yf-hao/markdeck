import { describe, expect, it } from 'vitest'
import { projectManifestSchema, projectNameSchema } from './project'

describe('project manifest validation', () => {
  it('accepts a valid MarkDeck project manifest', () => {
    expect(
      projectManifestSchema.safeParse({
        schemaVersion: 1,
        id: '550e8400-e29b-41d4-a716-446655440000',
        name: '课堂演示',
        mainDocument: 'lesson.md',
        defaultTheme: 'themes/classroom.yaml',
      }).success,
    ).toBe(true)
  })

  it('rejects project paths that escape the project directory', () => {
    expect(
      projectManifestSchema.safeParse({
        schemaVersion: 1,
        id: '550e8400-e29b-41d4-a716-446655440000',
        name: '课堂演示',
        mainDocument: '../outside.md',
        defaultTheme: 'themes/classroom.yaml',
      }).success,
    ).toBe(false)
  })

  it('rejects names that are unsafe as directory names', () => {
    expect(projectNameSchema.safeParse('../lesson').success).toBe(false)
  })
})
