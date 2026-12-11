import type { ChapterProgressContext } from '../core/model'

export class ChapterProgressTracker {
  private currentChapter = 0
  readonly totalChapters: number

  constructor(totalChapters: number) {
    if (!Number.isInteger(totalChapters) || totalChapters < 0) {
      throw new RangeError('一级标题总数必须是非负整数。')
    }
    this.totalChapters = totalChapters
  }

  snapshot(): ChapterProgressContext {
    return {
      totalChapters: this.totalChapters,
      currentChapter: this.currentChapter,
    }
  }

  enterNextChapter(): ChapterProgressContext {
    if (this.currentChapter >= this.totalChapters) {
      throw new RangeError('当前章节数不能超过一级标题总数。')
    }
    this.currentChapter += 1
    return this.snapshot()
  }
}
