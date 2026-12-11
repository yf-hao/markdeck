import type { ListItemStyle, ListComponent } from '../../project/domain/reusableComponent'
import { getBuiltInListMarkerSvgDataUrl } from '../../project/domain/listMarkerSvg'

function getMarkerFootprint(style: ListItemStyle): number {
  const isTextMarker = style.marker === 'decimal'
    || style.marker === 'lower-alpha'
  const markerWidth = isTextMarker ? style.markerSize * 3 : style.markerSize
  return markerWidth + style.markerSpacing + Math.max(0, -style.markerOffsetX)
}

export function getListContentIndent(component: ListComponent): number {
  const minimumIndent = [
    component.itemStyle,
    ...component.alternateItemStyles,
  ].reduce((indent, style) => Math.max(indent, getMarkerFootprint(style)), 0)
  return Math.max(component.itemStyle.indent, minimumIndent)
}

function getItemRules(
  selector: string,
  customMarkerSelector: string,
  textLinkSelector: string,
  style: ListItemStyle,
): string {
  const fontWeight = style.fontWeight === 'medium' ? 500 : style.fontWeight
  const markerVerticalOffset = style.fontSize * 0.05 + style.markerOffsetY
  const markerVerticalAdjustment = markerVerticalOffset >= 0
    ? `+ ${markerVerticalOffset}px`
    : `- ${Math.abs(markerVerticalOffset)}px`
  const markerTransform = `translate(${style.markerOffsetX}px, calc(-50% ${markerVerticalAdjustment}))`
  const markerContents = {
    decimal: 'counter(list-item) "."',
    'lower-alpha': 'counter(list-item, lower-alpha) "."',
  }
  const markerImage = style.marker === 'custom-image'
    ? style.markerImageDataUrl
    : style.marker === 'disc' || style.marker === 'circle' || style.marker === 'square'
      ? getBuiltInListMarkerSvgDataUrl(style.marker, style.markerColor)
      : undefined
  if (style.marker === 'custom-image' && !markerImage) {
    throw new Error('自定义项目符号缺少图片数据。')
  }
  const markerContent = style.marker === 'decimal'
    ? markerContents.decimal
    : style.marker === 'lower-alpha'
      ? markerContents['lower-alpha']
      : style.marker === 'custom-image' && style.markerOverlay === 'decimal'
        ? 'counter(list-item)'
        : style.marker === 'custom-image' && style.markerOverlay === 'lower-alpha'
          ? 'counter(list-item, lower-alpha)'
          : undefined
  const markerOverlayFontSize = Math.max(1, Math.round(style.markerSize * 0.6))
  const markerRules = markerImage
    ? `${customMarkerSelector}{content:${markerContent ?? '""'};position:absolute;top:50%;transform:${markerTransform};right:calc(100% + ${style.markerSpacing}px);display:grid;place-items:center;width:${style.markerSize}px;height:${style.markerSize}px;color:${style.markerColor};font-size:${style.markerOverlay === 'none' ? 0 : markerOverlayFontSize}px;line-height:1;background-image:url("${markerImage}");background-size:100% 100%;background-repeat:no-repeat;background-position:center}`
    : markerContent
      ? `${customMarkerSelector}{content:${markerContent};position:absolute;top:50%;transform:${markerTransform};right:calc(100% + ${style.markerSpacing}px);display:flex;align-items:center;height:${style.markerSize}px;color:${style.markerColor};font-size:${style.markerSize}px;line-height:${style.markerSize}px;text-align:right;white-space:nowrap}`
      : ''

  return `${selector}{position:relative;color:${style.textColor};background-color:${style.backgroundColor};border:${style.borderWidth}px solid ${style.borderColor};font-size:${style.fontSize}px;font-weight:${fontWeight};margin-bottom:${style.itemSpacing}px;list-style-type:none}
${textLinkSelector}{color:${style.textColor}}
${markerRules}`
}

export function renderListComponent(component: ListComponent, selector: string): string {
  const listSelector = `${selector}>ul,${selector}>ol`
  const itemSelector = `${selector}>ul>li,${selector}>ol>li`
  const customMarkerSelector = `${selector}>ul>li::before,${selector}>ol>li::before`
  const textLinkSelector = `${selector}>ul>li a,${selector}>ol>li a`
  let styles = `${listSelector}{padding-left:${getListContentIndent(component)}px}
${getItemRules(itemSelector, customMarkerSelector, textLinkSelector, component.itemStyle)}`
  const alternateStyle = component.alternateItemStyles[0]
  if (alternateStyle) {
    styles += `\n${getItemRules(
      `${selector}>ul>li:nth-child(even),${selector}>ol>li:nth-child(even)`,
      `${selector}>ul>li:nth-child(even)::before,${selector}>ol>li:nth-child(even)::before`,
      `${selector}>ul>li:nth-child(even) a,${selector}>ol>li:nth-child(even) a`,
      alternateStyle,
    )}`
  }
  return styles
}
