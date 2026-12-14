import {
  createEmptyMotionDocument,
  parseMotionDocument,
  serializeMotionDocument,
  type MotionDocument,
} from '../domain/motion'

const motionDraftKey = 'markdeck.motion'

export function readBrowserMotionDraft(
  storage: Pick<Storage, 'getItem'>,
): MotionDocument {
  const savedDocument = storage.getItem(motionDraftKey)
  return savedDocument
    ? parseMotionDocument(savedDocument)
    : createEmptyMotionDocument()
}

export function saveBrowserMotionDraft(
  storage: Pick<Storage, 'setItem'>,
  document: MotionDocument,
): void {
  storage.setItem(motionDraftKey, serializeMotionDocument(document))
}
