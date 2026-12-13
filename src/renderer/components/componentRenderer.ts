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
): string {
  switch (component.type) {
    case 'list':
      return renderListComponent(component, selector, fontSizeOverride, lineHeightOverride)
    case 'table':
      return renderTableComponent(component, selector)
    case 'shape':
      return inline
        ? renderShapeComponentInline(component, selector)
        : renderShapeComponent(component, selector)
  }
}
