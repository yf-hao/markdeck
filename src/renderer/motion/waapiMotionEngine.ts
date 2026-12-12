import type { MotionStep } from '../../project/domain/motion'
import type { MotionEngine, MotionPlayback } from './motionEngine'

export function getWaapiKeyframes(step: MotionStep): Keyframe[] {
  switch (step.effect) {
    case 'fade-in':
      return [{ opacity: 0 }, { opacity: 1 }]
    case 'rise-in':
      return [
        { opacity: 0, translate: '0px 24px' },
        { opacity: 1, translate: '0px 0px' },
      ]
    case 'slide-in': {
      const offset = step.direction === 'left' || step.direction === 'right'
        ? `${step.direction === 'left' ? '-32px' : '32px'} 0px`
        : `0px ${step.direction === 'up' ? '-32px' : '32px'}`
      return [
        { opacity: 0, translate: offset },
        { opacity: 1, translate: '0px 0px' },
      ]
    }
    case 'emphasis':
      return [
        { scale: '1' },
        { scale: '1.06' },
        { scale: '1' },
      ]
    default: {
      const unsupported: never = step
      throw new Error(`Unsupported motion effect: ${unsupported}`)
    }
  }
}

export function createWaapiMotionEngine(): MotionEngine {
  return {
    prepare(step, targets): MotionPlayback {
      const uniqueTargets = [...new Set(targets)]
      if (uniqueTargets.length === 0) {
        throw new Error('动效步骤没有可执行的目标。')
      }

      const keyframes = getWaapiKeyframes(step)
      const options: KeyframeAnimationOptions = {
        duration: step.durationMs,
        delay: step.delayMs,
        easing: step.easing,
        fill: 'both',
      }
      const animations = uniqueTargets.map((target) => {
        const animation = target.animate(keyframes, options)
        animation.pause()
        animation.currentTime = 0
        return animation
      })

      const run = (direction: 1 | -1) => {
        const startTime = direction === 1 ? 0 : step.delayMs + step.durationMs
        const completions = animations.map((animation) => {
          animation.currentTime = startTime
          animation.playbackRate = direction
          animation.play()
          return animation.finished
        })
        return Promise.all(completions).then(() => undefined)
      }

      return {
        play: () => run(1),
        reverse: () => run(-1),
        cancel: () => animations.forEach((animation) => animation.cancel()),
      }
    },
  }
}
