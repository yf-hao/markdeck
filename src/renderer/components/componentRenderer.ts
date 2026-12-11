import type { ReusableComponent } from '../../project/domain/reusableComponent'
import { renderListComponent } from './listComponentRenderer'
import { renderTableComponent } from './tableComponentRenderer'

export function renderComponentStyles(
  component: ReusableComponent,
  selector: string,
  fontSizeOverride?: string,
  lineHeightOverride?: string,
): string {
  switch (component.type) {
    case 'list':
      return renderListComponent(component, selector, fontSizeOverride, lineHeightOverride)
    case 'table':
      return renderTableComponent(component, selector)
  }
}
