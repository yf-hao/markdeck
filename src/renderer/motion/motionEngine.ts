import type { MotionStep } from '../../project/domain/motion'

export interface MotionPlayback {
  play(): Promise<void>
  reverse(): Promise<void>
  cancel(): void
}

export interface MotionEngine {
  /** Prepares a paused step so its resolved targets can begin together when played. */
  prepare(step: MotionStep, targets: readonly HTMLElement[]): MotionPlayback
}
