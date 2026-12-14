import {
  motionDocumentSchema,
  type MotionEffectId,
  type MotionDocument,
  type MotionTrigger,
} from '../domain/motion'

export function updateMotionStepEffect(
  document: MotionDocument,
  slideId: string,
  stepId: string,
  effect: MotionEffectId,
): MotionDocument {
  const slide = document.slides[slideId]
  if (!slide) throw new Error(`幻灯片“${slideId}”没有动效步骤。`)
  const stepIndex = slide.steps.findIndex((step) => step.id === stepId)
  if (stepIndex < 0) throw new Error(`找不到动效步骤“${stepId}”。`)

  const steps = slide.steps.map((step, index) => {
    if (index !== stepIndex) return step
    if ('direction' in step) {
      const { direction, ...stepWithoutDirection } = step
      return effect === 'slide-in'
        ? { ...stepWithoutDirection, effect, direction }
        : { ...stepWithoutDirection, effect }
    }
    return { ...step, effect }
  })
  return motionDocumentSchema.parse({
    ...document,
    slides: { ...document.slides, [slideId]: { ...slide, steps } },
  })
}

export function updateMotionStepTrigger(
  document: MotionDocument,
  slideId: string,
  stepId: string,
  trigger: MotionTrigger,
): MotionDocument {
  const slide = document.slides[slideId]
  if (!slide) throw new Error(`幻灯片“${slideId}”没有动效步骤。`)
  const stepIndex = slide.steps.findIndex((step) => step.id === stepId)
  if (stepIndex < 0) throw new Error(`找不到动效步骤“${stepId}”。`)
  if (stepIndex === 0 && trigger === 'sync') {
    throw new Error('第一步没有可同步的前序步骤。')
  }

  const steps = slide.steps.map((step, index) => (
    index === stepIndex ? { ...step, trigger } : step
  ))
  return motionDocumentSchema.parse({
    ...document,
    slides: { ...document.slides, [slideId]: { ...slide, steps } },
  })
}

export function removeMotionStep(
  document: MotionDocument,
  slideId: string,
  stepId: string,
): MotionDocument {
  const slide = document.slides[slideId]
  if (!slide) throw new Error(`幻灯片“${slideId}”没有动效步骤。`)
  const steps = slide.steps.filter((step) => step.id !== stepId)
  if (steps.length === slide.steps.length) {
    throw new Error(`找不到动效步骤“${stepId}”。`)
  }
  if (steps[0]?.trigger === 'sync') {
    steps[0] = { ...steps[0], trigger: 'auto' }
  }

  const slides = { ...document.slides }
  if (steps.length === 0 && Object.keys(slide.decorations).length === 0) {
    delete slides[slideId]
  } else {
    slides[slideId] = { ...slide, steps }
  }
  return motionDocumentSchema.parse({ ...document, slides })
}
