import type { ReusableComponent } from '../../project/domain/reusableComponent'
import { renderListComponent } from './listComponentRenderer'
import { renderShapeComponent, renderShapeComponentInline } from './shapeComponentRenderer'
import { renderTableComponent } from './tableComponentRenderer'

export function renderComponentStyles(
  component: ReusableComponent,
  selector: string,
  fontSizeOverride?: string,
  lineHeightOverride?: string,
  inline = false,
  textColorOverride?: string,
): string {
  switch (component.type) {
    case 'list':
      return renderListComponent(component, selector, fontSizeOverride, lineHeightOverride, textColorOverride)
    case 'table':
      return renderTableComponent(component, selector, textColorOverride)
    case 'shape':
      return inline
        ? renderShapeComponentInline(component, selector, textColorOverride)
        : renderShapeComponent(component, selector, textColorOverride)
  }
}
