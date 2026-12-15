import {
  getDefaultListMarkerOverlayColor,
  updateListComponentItemStyle,
  type ListComponent,
  type ListItemStyle,
} from '../domain/reusableComponent'
import { ComponentColorField } from './ComponentColorField'
import { ComponentNumberField } from './ComponentNumberField'
import { ComponentRangeField } from './ComponentRangeField'
import { ListMarkerPicker } from './ListMarkerPicker'
import { ThemedSelect, type ThemedSelectOption } from './ThemedSelect'

const markerOverlayOptions: readonly ThemedSelectOption<ListItemStyle['markerOverlay']>[] = [
  { value: 'none', label: '不叠加' },
  { value: 'decimal', label: '数字' },
  { value: 'lower-alpha', label: '小写字母' },
]

interface ListStyleEditorProps {
  component: ListComponent
  onChange: (component: ListComponent) => void
}

function updateItemStyle(
  component: ListComponent,
  onChange: (component: ListComponent) => void,
  update: Partial<ListItemStyle>,
) {
  onChange(updateListComponentItemStyle(component, update))
}

export function ListStyleEditor({ component, onChange }: ListStyleEditorProps) {
  const alternateStyle = component.alternateItemStyles[0]
  const usesCustomImageMarker = component.itemStyle.marker === 'custom-image'
  const supportsMarkerOverlay = usesCustomImageMarker
    || component.itemStyle.marker === 'disc'
    || component.itemStyle.marker === 'circle'
    || component.itemStyle.marker === 'square'
  const showMarkerOverlayColor = supportsMarkerOverlay && component.itemStyle.markerOverlay !== 'none'

  return (
    <div className="component-style-fields">
      <label className="component-style-row">
        <span>文字颜色</span>
        <ComponentColorField
          label="文字颜色"
          value={component.itemStyle.textColor}
          onChange={(textColor) => updateItemStyle(component, onChange, { textColor })}
        />
      </label>
      <label className="component-style-row">
        <span>项目背景</span>
        <ComponentColorField
          label="项目背景"
          value={component.itemStyle.backgroundColor}
          allowTransparent
          onChange={(backgroundColor) => updateItemStyle(component, onChange, { backgroundColor })}
        />
      </label>
      <ComponentNumberField
        label="字体大小"
        min={8}
        max={96}
        value={component.itemStyle.fontSize}
        onChange={(fontSize) => updateItemStyle(component, onChange, { fontSize })}
      />
      <ComponentNumberField
        label="缩进"
        min={0}
        value={component.itemStyle.indent}
        onChange={(indent) => updateItemStyle(component, onChange, { indent })}
      />
      <ComponentNumberField
        label="项间距"
        min={0}
        max={96}
        value={component.itemStyle.itemSpacing}
        onChange={(itemSpacing) => updateItemStyle(component, onChange, { itemSpacing })}
      />
      <details className="inspector-advanced">
        <summary>项目符号</summary>
        <div className="component-marker-settings-group">
          <strong>外观</strong>
          <div className="component-marker-settings-fields">
            <div className="component-style-row">
              <span>符号类型</span>
              <ListMarkerPicker
                value={component.itemStyle.marker}
                onSelect={(marker, markerImageDataUrl) => updateItemStyle(component, onChange, {
                  marker,
                  markerImageDataUrl: marker === 'custom-image' ? markerImageDataUrl : undefined,
                  markerOverlay: marker === 'custom-image'
                    || marker === 'disc'
                    || marker === 'circle'
                    || marker === 'square'
                    ? component.itemStyle.markerOverlay
                    : 'none',
                })}
              />
            </div>
            {supportsMarkerOverlay && (
              <label className="component-style-row">
                <span>叠加内容</span>
                <ThemedSelect
                  ariaLabel="符号叠加内容"
                  value={component.itemStyle.markerOverlay}
                  options={markerOverlayOptions}
                  onValueChange={(markerOverlay) => updateItemStyle(component, onChange, { markerOverlay })}
                />
              </label>
            )}
            {supportsMarkerOverlay && component.itemStyle.markerOverlay !== 'none' && (
              <ComponentNumberField
                label="叠加文字大小"
                min={1}
                max={100}
                unit="%"
                value={component.itemStyle.markerOverlaySize}
                onChange={(markerOverlaySize) => updateItemStyle(component, onChange, { markerOverlaySize })}
              />
            )}
            {!usesCustomImageMarker && (
              <label className="component-style-row">
                <span>项目符号颜色</span>
                <ComponentColorField
                  label="项目符号颜色"
                  value={component.itemStyle.markerColor}
                  allowAlpha
                  opacity={component.itemStyle.markerOpacity}
                  onChange={(markerColor, markerOpacity) => updateItemStyle(component, onChange, {
                    markerColor,
                    markerOpacity: markerOpacity ?? component.itemStyle.markerOpacity,
                  })}
                />
              </label>
            )}
            {showMarkerOverlayColor && (
              <label className="component-style-row">
                <span>叠加文字颜色</span>
                <ComponentColorField
                  label="叠加文字颜色"
                  value={component.itemStyle.markerOverlayColor ?? getDefaultListMarkerOverlayColor(
                    component.itemStyle.marker,
                    component.itemStyle.markerColor,
                  )}
                  allowAlpha
                  opacity={component.itemStyle.markerOverlayOpacity}
                  onChange={(markerOverlayColor, markerOverlayOpacity) => updateItemStyle(component, onChange, {
                    markerOverlayColor,
                    markerOverlayOpacity: markerOverlayOpacity ?? component.itemStyle.markerOverlayOpacity,
                  })}
                />
              </label>
            )}
            <ComponentNumberField
              label="符号大小（设计 px）"
              min={1}
              max={96}
              value={component.itemStyle.markerSize}
              onChange={(markerSize) => updateItemStyle(component, onChange, { markerSize })}
            />
          </div>
        </div>
        <div className="component-marker-settings-group">
          <strong>位置与间距</strong>
          <div className="component-marker-settings-fields">
            <ComponentNumberField
              label="符号与文字间距"
              min={0}
              value={component.itemStyle.markerSpacing}
              onChange={(markerSpacing) => updateItemStyle(component, onChange, { markerSpacing })}
            />
            <ComponentRangeField
              label="水平微调"
              min={-24}
              max={24}
              value={component.itemStyle.markerOffsetX}
              title="正值向右，负值向左"
              onChange={(markerOffsetX) => updateItemStyle(component, onChange, { markerOffsetX })}
            />
            <ComponentRangeField
              label="垂直微调"
              min={-24}
              max={24}
              value={component.itemStyle.markerOffsetY}
              title="正值向下，负值向上"
              onChange={(markerOffsetY) => updateItemStyle(component, onChange, { markerOffsetY })}
            />
          </div>
        </div>
      </details>
      <label className="component-toggle-field">
        <input
          type="checkbox"
          checked={alternateStyle !== undefined}
          onChange={(event) => onChange({
            ...component,
            alternateItemStyles: event.target.checked
              ? [{ ...component.itemStyle, backgroundColor: '#f4f7fb' }]
              : [],
          })}
        />
        交替强调偶数项
      </label>
      {alternateStyle && (
        <label className="component-style-row">
          <span>偶数项底色</span>
          <ComponentColorField
            label="偶数项底色"
            value={alternateStyle.backgroundColor}
            allowTransparent
            onChange={(backgroundColor) => onChange({
              ...component,
              alternateItemStyles: [{ ...alternateStyle, backgroundColor }],
            })}
          />
        </label>
      )}
    </div>
  )
}
