import type { CSSProperties } from 'react'
import type { ReusableComponent } from '../domain/reusableComponent'
import { getBuiltInListMarkerSvgDataUrl } from '../domain/listMarkerSvg'
import { getListContentIndent } from '../../renderer/components/listComponentRenderer'

function getFontWeight(value: string): number | 'normal' | 'bold' {
  if (value === 'medium') return 500
  return value === 'bold' ? 'bold' : 'normal'
}

export function ComponentEditorCanvas({ component }: { component: ReusableComponent | null }) {
  if (!component) {
    return (
      <section className="component-editor-canvas is-empty" aria-label="组件预览画布">
        <div>
          <strong>创建一个可复用组件</strong>
          <span>列表或表格模板会根据 Markdown 数据自动重复样式。</span>
        </div>
      </section>
    )
  }

  return (
    <section className="component-editor-canvas" aria-label="组件预览画布">
      <div className="component-canvas-heading">
        <span>样式预览</span>
        <small>示例内容仅用于预览</small>
      </div>
      <article className="component-preview-sheet">
        {component.type === 'list' ? (
          <ul
            className="component-preview-list"
            style={{ paddingLeft: getListContentIndent(component) }}
          >
            {['第一条示例内容', '第二条示例内容', '第三条示例内容'].map((text, index) => {
              const style = index % 2 === 1 && component.alternateItemStyles[0]
                ? component.alternateItemStyles[0]
                : component.itemStyle
              const markerLabel = style.marker === 'decimal'
                ? `${index + 1}.`
                : style.marker === 'lower-alpha'
                  ? `${String.fromCharCode(97 + index)}.`
                  : style.marker === 'custom-image' && style.markerOverlay === 'decimal'
                    ? `${index + 1}`
                    : style.marker === 'custom-image' && style.markerOverlay === 'lower-alpha'
                      ? String.fromCharCode(97 + index)
                      : ''
              const markerImage = style.marker === 'custom-image'
                ? style.markerImageDataUrl
                : style.marker === 'disc' || style.marker === 'circle' || style.marker === 'square'
                  ? getBuiltInListMarkerSvgDataUrl(style.marker, style.markerColor)
                  : undefined
              const hasMarkerOverlay = style.marker === 'custom-image' && style.markerOverlay !== 'none'
              const markerOverlayFontSize = Math.max(1, Math.round(style.markerSize * 0.6))
              const markerVerticalOffset = style.fontSize * 0.05 + style.markerOffsetY
              const markerVerticalAdjustment = markerVerticalOffset >= 0
                ? `+ ${markerVerticalOffset}px`
                : `- ${Math.abs(markerVerticalOffset)}px`
              const listItemStyle: CSSProperties = {
                position: 'relative',
                color: style.textColor,
                backgroundColor: style.backgroundColor,
                border: `${style.borderWidth}px solid ${style.borderColor}`,
                fontSize: style.fontSize,
                fontWeight: getFontWeight(style.fontWeight),
                marginBottom: style.itemSpacing,
                listStyleType: 'none',
              }
              return (
                <li
                  key={text}
                  style={listItemStyle}
                >
                  <span
                    className="component-preview-marker"
                    style={{
                      position: 'absolute',
                      top: '50%',
                      transform: `translate(${style.markerOffsetX}px, calc(-50% ${markerVerticalAdjustment}))`,
                      right: `calc(100% + ${style.markerSpacing}px)`,
                      color: style.markerColor,
                      fontSize: hasMarkerOverlay ? markerOverlayFontSize : style.markerSize,
                      lineHeight: hasMarkerOverlay ? 1 : `${style.markerSize}px`,
                      textAlign: markerImage ? 'center' : 'right',
                      whiteSpace: 'nowrap',
                      ...(markerImage
                        ? {
                          display: 'grid',
                          placeItems: 'center',
                          width: style.markerSize,
                          height: style.markerSize,
                          backgroundImage: `url("${markerImage}")`,
                          backgroundRepeat: 'no-repeat',
                          backgroundPosition: 'center',
                          backgroundSize: '100% 100%',
                        }
                        : {}),
                    }}
                  >
                    {markerLabel}
                  </span>
                  {text}
                </li>
              )
            })}
          </ul>
        ) : (
          <table className="component-preview-table">
            <thead>
              <tr>
                {['标题', '说明', '备注'].map((text) => (
                  <th
                    key={text}
                    style={{
                      color: component.headerStyle.textColor,
                      backgroundColor: component.headerStyle.backgroundColor,
                      borderColor: component.headerStyle.borderColor,
                      fontSize: component.headerStyle.fontSize,
                      fontWeight: getFontWeight(component.headerStyle.fontWeight),
                      padding: `${component.headerStyle.paddingY}px ${component.headerStyle.paddingX}px`,
                    }}
                  >
                    {text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {['第一行', '第二行', '第三行'].map((text, index) => {
                const style = component.bodyRowStyles[index % component.bodyRowStyles.length]
                return (
                  <tr key={text}>
                    {[text, '自动套用样式', 'Markdown 数据'].map((cell) => (
                      <td
                        key={cell}
                        style={{
                          color: style.textColor,
                          backgroundColor: style.backgroundColor,
                          borderColor: style.borderColor,
                          fontSize: style.fontSize,
                          fontWeight: getFontWeight(style.fontWeight),
                          padding: `${style.paddingY}px ${style.paddingX}px`,
                        }}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </article>
    </section>
  )
}
