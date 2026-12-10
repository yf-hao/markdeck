import type { ReusableComponent } from '../../project/domain/reusableComponent'
import { renderListComponent } from './listComponentRenderer'
import { renderTableComponent } from './tableComponentRenderer'

export function renderComponentStyles(
  component: ReusableComponent,
  selector: string,
): string {
  switch (component.type) {
    case 'list':
      return renderListComponent(component, selector)
    case 'table':
      return renderTableComponent(component, selector)
  }
}
