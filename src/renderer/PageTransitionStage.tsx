import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { PresentationTheme } from '../project/domain/theme'

interface PageTransitionStageProps {
  slideId: string
  slideIndex: number
  effect: PresentationTheme['pageTransition']['effect']
  durationMs: number
  children: ReactNode
}

interface OutgoingSlide {
  slideId: string
  child: ReactNode
  direction: 'forward' | 'backward'
  effect: Exclude<PresentationTheme['pageTransition']['effect'], 'none'>
  durationMs: number
}

export function PageTransitionStage({
  slideId,
  slideIndex,
  effect,
  durationMs,
  children,
}: PageTransitionStageProps) {
  const currentSlide = useRef({ slideId, slideIndex, child: children })
  const [outgoingSlide, setOutgoingSlide] = useState<OutgoingSlide | null>(null)
  const reducedMotion = typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (currentSlide.current.slideId !== slideId) {
    const previous = currentSlide.current
    currentSlide.current = { slideId, slideIndex, child: children }
    if (effect !== 'none' && !reducedMotion) {
      setOutgoingSlide({
        slideId: previous.slideId,
        child: previous.child,
        direction: slideIndex >= previous.slideIndex ? 'forward' : 'backward',
        effect,
        durationMs,
      })
    } else {
      setOutgoingSlide(null)
    }
  } else {
    currentSlide.current = { slideId, slideIndex, child: children }
  }

  useEffect(() => {
    if (!outgoingSlide) return
    const timeout = window.setTimeout(() => setOutgoingSlide(null), outgoingSlide.durationMs)
    return () => window.clearTimeout(timeout)
  }, [outgoingSlide])

  return (
    <div
      className="page-transition-stage"
      style={{ '--page-transition-duration': `${outgoingSlide?.durationMs ?? durationMs}ms` } as CSSProperties}
    >
      <div
        key={slideId}
        className={`page-transition-layer${outgoingSlide ? ' page-transition-enter' : ''}`}
        data-page-effect={outgoingSlide?.effect}
        data-page-direction={outgoingSlide?.direction}
      >
        {children}
      </div>
      {outgoingSlide && (
        <div
          key={outgoingSlide.slideId}
          className="page-transition-layer page-transition-exit"
          data-page-effect={outgoingSlide.effect}
          data-page-direction={outgoingSlide.direction}
          aria-hidden="true"
        >
          {outgoingSlide.child}
        </div>
      )}
    </div>
  )
}
