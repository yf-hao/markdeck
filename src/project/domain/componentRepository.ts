import type { ReusableComponent } from './reusableComponent'

export interface ComponentRepository {
  list(): Promise<ReusableComponent[]>
  get(id: string): Promise<ReusableComponent | null>
  save(component: ReusableComponent): Promise<void>
  delete(id: string): Promise<void>
}
