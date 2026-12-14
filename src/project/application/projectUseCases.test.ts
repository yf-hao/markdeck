import { describe, expect, it, vi } from 'vitest'
import type { ProjectGateway } from '../domain/project'
import {
  createProject,
  saveProjectDocument,
  saveProjectMotionDocument,
  saveProjectShapeGraphics,
} from './projectUseCases'

const unexpectedGatewayCall = async (): Promise<never> => {
  throw new Error('Unexpected project gateway call')
}

describe('project use cases', () => {
  it('validates and normalizes a project name before creating it', async () => {
    const gateway: ProjectGateway = {
      createProject: vi.fn().mockResolvedValue(null),
      openProject: vi.fn().mockResolvedValue(null),
      saveDocument: vi.fn().mockResolvedValue(undefined),
      saveTheme: vi.fn().mockResolvedValue(undefined),
      saveShapeGraphics: vi.fn().mockResolvedValue(undefined),
      saveMotionDocument: vi.fn().mockResolvedValue(undefined),
      saveAsset: vi.fn().mockResolvedValue({ path: 'assets/logo.png', dataUrl: 'data:image/png;base64,AA==' }),
      activateTheme: vi.fn().mockResolvedValue(null),
      createTheme: vi.fn().mockResolvedValue(null),
      deleteTheme: vi.fn(unexpectedGatewayCall),
      duplicateTheme: vi.fn(unexpectedGatewayCall),
      renameTheme: vi.fn(unexpectedGatewayCall),
    }

    await createProject(gateway, '  课程演示  ')

    expect(gateway.createProject).toHaveBeenCalledWith('课程演示')
  })

  it('does not call the gateway for an invalid project name', async () => {
    const gateway: ProjectGateway = {
      createProject: vi.fn().mockResolvedValue(null),
      openProject: vi.fn().mockResolvedValue(null),
      saveDocument: vi.fn().mockResolvedValue(undefined),
      saveTheme: vi.fn().mockResolvedValue(undefined),
      saveShapeGraphics: vi.fn().mockResolvedValue(undefined),
      saveMotionDocument: vi.fn().mockResolvedValue(undefined),
      saveAsset: vi.fn().mockResolvedValue({ path: 'assets/logo.png', dataUrl: 'data:image/png;base64,AA==' }),
      activateTheme: vi.fn().mockResolvedValue(null),
      createTheme: vi.fn().mockResolvedValue(null),
      deleteTheme: vi.fn(unexpectedGatewayCall),
      duplicateTheme: vi.fn(unexpectedGatewayCall),
      renameTheme: vi.fn(unexpectedGatewayCall),
    }

    await expect(createProject(gateway, '../outside')).rejects.toThrow()
    expect(gateway.createProject).not.toHaveBeenCalled()
  })

  it('delegates document persistence to the project gateway', async () => {
    const gateway: ProjectGateway = {
      createProject: vi.fn().mockResolvedValue(null),
      openProject: vi.fn().mockResolvedValue(null),
      saveDocument: vi.fn().mockResolvedValue(undefined),
      saveTheme: vi.fn().mockResolvedValue(undefined),
      saveShapeGraphics: vi.fn().mockResolvedValue(undefined),
      saveMotionDocument: vi.fn().mockResolvedValue(undefined),
      saveAsset: vi.fn().mockResolvedValue({ path: 'assets/logo.png', dataUrl: 'data:image/png;base64,AA==' }),
      activateTheme: vi.fn().mockResolvedValue(null),
      createTheme: vi.fn().mockResolvedValue(null),
      deleteTheme: vi.fn(unexpectedGatewayCall),
      duplicateTheme: vi.fn(unexpectedGatewayCall),
      renameTheme: vi.fn(unexpectedGatewayCall),
    }

    await saveProjectDocument(gateway, '# Updated')

    expect(gateway.saveDocument).toHaveBeenCalledWith('# Updated')
  })

  it('delegates page graphic persistence to the project gateway', async () => {
    const gateway: ProjectGateway = {
      createProject: vi.fn().mockResolvedValue(null),
      openProject: vi.fn().mockResolvedValue(null),
      saveDocument: vi.fn().mockResolvedValue(undefined),
      saveTheme: vi.fn().mockResolvedValue(undefined),
      saveShapeGraphics: vi.fn().mockResolvedValue(undefined),
      saveMotionDocument: vi.fn().mockResolvedValue(undefined),
      saveAsset: vi.fn().mockResolvedValue({ path: 'assets/logo.png', dataUrl: 'data:image/png;base64,AA==' }),
      activateTheme: vi.fn().mockResolvedValue(null),
      createTheme: vi.fn().mockResolvedValue(null),
      deleteTheme: vi.fn(unexpectedGatewayCall),
      duplicateTheme: vi.fn(unexpectedGatewayCall),
      renameTheme: vi.fn(unexpectedGatewayCall),
    }

    await saveProjectShapeGraphics(gateway, 'schemaVersion: 1\nslides: {}\n')

    expect(gateway.saveShapeGraphics).toHaveBeenCalledWith('schemaVersion: 1\nslides: {}\n')
  })

  it('delegates motion document persistence to the project gateway', async () => {
    const gateway: ProjectGateway = {
      createProject: vi.fn().mockResolvedValue(null),
      openProject: vi.fn().mockResolvedValue(null),
      saveDocument: vi.fn().mockResolvedValue(undefined),
      saveTheme: vi.fn().mockResolvedValue(undefined),
      saveShapeGraphics: vi.fn().mockResolvedValue(undefined),
      saveMotionDocument: vi.fn().mockResolvedValue(undefined),
      saveAsset: vi.fn().mockResolvedValue({ path: 'assets/logo.png', dataUrl: 'data:image/png;base64,AA==' }),
      activateTheme: vi.fn().mockResolvedValue(null),
      createTheme: vi.fn().mockResolvedValue(null),
      deleteTheme: vi.fn(unexpectedGatewayCall),
      duplicateTheme: vi.fn(unexpectedGatewayCall),
      renameTheme: vi.fn(unexpectedGatewayCall),
    }

    await saveProjectMotionDocument(gateway, 'schemaVersion: 1\nslides: {}\ncontentPositions: {}\n')

    expect(gateway.saveMotionDocument).toHaveBeenCalledWith(
      'schemaVersion: 1\nslides: {}\ncontentPositions: {}\n',
    )
  })
})
