import { Fragment } from 'react'
import type { ChapterProgressContext } from '../core/model'
import type { ThemeElement } from '../project/domain/theme'

interface ChapterProgressBarProps {
  element: Extract<ThemeElement, { type: 'chapterProgress' }>
  progress?: ChapterProgressContext
}

function colorWithOpacity(color: string, opacity: number): string {
  const red = Number.parseInt(color.slice(1, 3), 16)
  const green = Number.parseInt(color.slice(3, 5), 16)
  const blue = Number.parseInt(color.slice(5, 7), 16)
  return `rgba(${red}, ${green}, ${blue}, ${Math.max(0, Math.min(100, opacity)) / 100})`
}

export function ChapterProgressBar({ element, progress }: ChapterProgressBarProps) {
  const totalChapters = Math.max(0, Math.floor(progress?.totalChapters ?? 0))
  if (totalChapters === 0) return null

  const currentChapter = Math.max(0, Math.min(totalChapters, Math.floor(progress?.currentChapter ?? 0)))

  return (
    <div
      role="progressbar"
      aria-label="章节进度"
      aria-valuemin={0}
      aria-valuemax={totalChapters}
      aria-valuenow={currentChapter}
      style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}
    >
      {Array.from({ length: totalChapters }, (_, index) => (
        <Fragment key={index}>
          <span
            aria-hidden="true"
            className={`chapter-progress-segment${index < currentChapter ? ' is-complete' : ' is-remaining'}`}
            style={{
              flex: '1 1 0',
              minWidth: 0,
              backgroundColor: index < currentChapter
                ? colorWithOpacity(element.completedColor, element.completedOpacity)
                : colorWithOpacity(element.remainingColor, element.remainingOpacity),
            }}
          />
          {element.showSeparators && index < totalChapters - 1 && (
            <span
              aria-hidden="true"
              className="chapter-progress-separator"
              style={{
                flex: `0 0 ${element.separatorWidth}px`,
                backgroundColor: colorWithOpacity(element.separatorColor, element.separatorOpacity),
              }}
            />
          )}
        </Fragment>
      ))}
    </div>
  )
}
