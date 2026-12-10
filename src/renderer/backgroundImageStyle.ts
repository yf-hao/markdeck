import type { ThemeElement } from '../project/domain/theme'

type BackgroundImageSettings = Pick<
  Extract<ThemeElement, { type: 'shape' }>,
  'backgroundFit' | 'backgroundPositionX' | 'backgroundPositionY' | 'backgroundScale'
>

export function getBackgroundImageStyle(element: BackgroundImageSettings) {
  const fit = element.backgroundFit ?? 'cover'
  const backgroundSize = fit === 'stretch'
    ? '100% 100%'
    : fit === 'horizontal'
      ? '100% auto'
      : fit === 'vertical'
        ? 'auto 100%'
    : fit === 'original'
      ? 'auto'
      : fit === 'custom'
        ? `${element.backgroundScale ?? 100}% auto`
        : fit

  return {
    backgroundPosition: `${element.backgroundPositionX ?? 50}% ${element.backgroundPositionY ?? 50}%`,
    backgroundRepeat: 'no-repeat',
    backgroundSize,
  }
}
