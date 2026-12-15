import {
  getDefaultListMarkerOverlayColor,
  type ListItemStyle,
  type ListComponent,
} from '../../project/domain/reusableComponent'
import { getBuiltInListMarkerSvgDataUrl } from '../../project/domain/listMarkerSvg'
import { toCanvasLength } from './canvasUnits'

function getMarkerFootprint(style: ListItemStyle): number {
  const isTextMarker = style.marker === 'decimal'
    || style.marker === 'lower-alpha'
  const markerWidth = isTextMarker ? style.markerSize * 3 : style.markerSize
  return markerWidth + style.markerSpacing + Math.max(0, -style.markerOffsetX)
}

function getColorWithOpacity(color: string, opacity: number): string {
  if (opacity >= 100) return color
  const channels = color.match(/[0-9a-f]{2}/gi)?.map((channel) => Number.parseInt(channel, 16))
  if (channels?.length !== 3) return color
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${opacity / 100})`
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
  fontSizeOverride?: string,
  lineHeightOverride?: string,
  textColorOverride?: string,
): string {
  const fontWeight = style.fontWeight === 'medium' ? 500 : style.fontWeight
  const textColor = textColorOverride ?? style.textColor
  const markerVerticalOffset = style.fontSize * 0.05 + style.markerOffsetY
  const markerVerticalAdjustment = markerVerticalOffset >= 0
    ? `+ ${toCanvasLength(markerVerticalOffset)}`
    : `- ${toCanvasLength(Math.abs(markerVerticalOffset))}`
  const markerTransform = `translate(${toCanvasLength(style.markerOffsetX)}, calc(-50% ${markerVerticalAdjustment}))`
  const markerColor = getColorWithOpacity(style.markerColor, style.markerOpacity)
  const markerOverlayColor = getColorWithOpacity(
    style.markerOverlayColor ?? getDefaultListMarkerOverlayColor(style.marker, style.markerColor),
    style.markerOverlayOpacity,
  )
  const markerContents = {
    decimal: 'counter(list-item) "."',
    'lower-alpha': 'counter(list-item, lower-alpha) "."',
  }
  const markerImage = style.marker === 'custom-image'
    ? style.markerImageDataUrl
    : style.marker === 'disc' || style.marker === 'circle' || style.marker === 'square'
      ? getBuiltInListMarkerSvgDataUrl(style.marker, markerColor)
      : undefined
  if (style.marker === 'custom-image' && !markerImage) {
    throw new Error('自定义项目符号缺少图片数据。')
  }
  const markerContent = style.marker === 'decimal'
    ? markerContents.decimal
    : style.marker === 'lower-alpha'
      ? markerContents['lower-alpha']
      : style.markerOverlay === 'decimal'
        ? 'counter(list-item)'
        : style.markerOverlay === 'lower-alpha'
          ? 'counter(list-item, lower-alpha)'
          : undefined
  const markerOverlayFontSize = Math.max(1, Math.round(style.markerSize * style.markerOverlaySize / 100))
  const markerRules = markerImage
    ? `${customMarkerSelector}{content:${markerContent ?? '""'};position:absolute;top:50%;transform:${markerTransform};right:calc(100% + ${toCanvasLength(style.markerSpacing)});display:grid;place-items:center;width:${toCanvasLength(style.markerSize)};height:${toCanvasLength(style.markerSize)};color:${markerOverlayColor};font-size:${toCanvasLength(style.markerOverlay === 'none' ? 0 : markerOverlayFontSize)};line-height:1;background-image:url("${markerImage}");background-size:100% 100%;background-repeat:no-repeat;background-position:center}`
    : markerContent
      ? `${customMarkerSelector}{content:${markerContent};position:absolute;top:50%;transform:${markerTransform};right:calc(100% + ${toCanvasLength(style.markerSpacing)});display:flex;align-items:center;height:${toCanvasLength(style.markerSize)};color:${markerColor};font-size:${toCanvasLength(style.markerSize)};line-height:${toCanvasLength(style.markerSize)};text-align:right;white-space:nowrap}`
      : ''

  const lineHeightRule = lineHeightOverride ? `;line-height:${lineHeightOverride}` : ''
  return `${selector}{position:relative;color:${textColor};background-color:${style.backgroundColor};border:${toCanvasLength(style.borderWidth)} solid ${style.borderColor};font-size:${fontSizeOverride ?? toCanvasLength(style.fontSize)};font-weight:${fontWeight};margin-bottom:${toCanvasLength(style.itemSpacing)};list-style-type:none${lineHeightRule}}
${textLinkSelector}{color:${textColor}}
${markerRules}`
}

export function renderListComponent(
  component: ListComponent,
  selector: string,
  fontSizeOverride?: string,
  lineHeightOverride?: string,
  textColorOverride?: string,
): string {
  const listSelector = `${selector}>ul,${selector}>ol`
  const itemSelector = `${selector}>ul>li,${selector}>ol>li`
  const customMarkerSelector = `${selector}>ul>li::before,${selector}>ol>li::before`
  const textLinkSelector = `${selector}>ul>li a,${selector}>ol>li a`
  const paragraphSelector = `${selector}>ul>li>p,${selector}>ol>li>p`
  const paragraphLineHeight = lineHeightOverride ? `;line-height:${lineHeightOverride}` : ''
  let styles = `${listSelector}{padding-left:${toCanvasLength(getListContentIndent(component))}!important}
  ${getItemRules(itemSelector, customMarkerSelector, textLinkSelector, component.itemStyle, fontSizeOverride, lineHeightOverride, textColorOverride)}
${paragraphSelector}{margin:0${paragraphLineHeight}}`
  const alternateStyle = component.alternateItemStyles[0]
  if (alternateStyle) {
    styles += `\n${getItemRules(
      `${selector}>ul>li:nth-child(even),${selector}>ol>li:nth-child(even)`,
      `${selector}>ul>li:nth-child(even)::before,${selector}>ol>li:nth-child(even)::before`,
      `${selector}>ul>li:nth-child(even) a,${selector}>ol>li:nth-child(even) a`,
      alternateStyle,
      fontSizeOverride,
      lineHeightOverride,
      textColorOverride,
    )}`
  }
  return styles
}
