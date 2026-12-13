import { defaultSchema, type Options } from 'rehype-sanitize'
import type { Plugin } from 'unified'
import {
  shapeComponentHasOverflow,
  type ReusableComponent,
} from '../project/domain/reusableComponent'
import { renderComponentStyles } from '../renderer/components/componentRenderer'

export interface ComponentDirectiveContext {
  components: ReadonlyMap<string, ReusableComponent>
  issues: string[]
  styles: string[]
  instanceCounter: { value: number }
}

type NodeRecord = Record<string, unknown>

function isNodeRecord(value: unknown): value is NodeRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getStringAttribute(node: NodeRecord, name: string): string | undefined {
  if (!isNodeRecord(node.attributes)) return undefined
  const value = node.attributes[name]
  return typeof value === 'string' ? value : undefined
}

function setContainerProperties(node: NodeRecord, classNames: string[]): void {
  const data = isNodeRecord(node.data) ? node.data : {}
  node.data = {
    ...data,
    hName: 'div',
    hProperties: { className: classNames },
  }
}

function visitComponentNodes(value: unknown, context: ComponentDirectiveContext): void {
  if (!isNodeRecord(value)) return
  if (value.type === 'containerDirective' && value.name === 'component') {
    const componentId = getStringAttribute(value, 'id')
    const requestedType = getStringAttribute(value, 'type')
    const component = componentId ? context.components.get(componentId) : undefined
    const children = Array.isArray(value.children) ? value.children.filter(isNodeRecord) : []
    const hasExpectedContent = component?.type === 'list'
      ? children.some((child) => child.type === 'list')
      : component?.type === 'table'
        ? children.some((child) => child.type === 'table')
        : component?.type === 'shape'
          ? children.length > 0
          : false

    if (!componentId || !requestedType) {
      context.issues.push('组件指令缺少有效的 type 或 id，已使用默认样式。')
      setContainerProperties(value, ['reusable-component'])
    } else if (!component) {
      context.issues.push(`找不到组件“${componentId}”，已使用默认样式。`)
      setContainerProperties(value, ['reusable-component'])
    } else if (component.type !== requestedType || !hasExpectedContent) {
      context.issues.push(`组件“${component.name}”与内容类型不匹配，已使用默认样式。`)
      setContainerProperties(value, ['reusable-component'])
    } else {
      const instanceClass = `reusable-component-instance-${context.instanceCounter.value++}`
      const selector = `.${instanceClass}`
      context.styles.push(renderComponentStyles(component, selector))
      const classNames = [
        'reusable-component',
        `reusable-component-${component.type}`,
        instanceClass,
      ]
      if (component.type === 'shape' && shapeComponentHasOverflow(component)) {
        classNames.push('reusable-component-overflow')
      }
      setContainerProperties(value, classNames)
    }
  }

  if (Array.isArray(value.children)) {
    for (const child of value.children) visitComponentNodes(child, context)
  }
}

const componentDirectivePlugin: Plugin<[ComponentDirectiveContext]> = (context) => (tree) => {
  visitComponentNodes(tree, context)
}

export function createComponentSanitizeSchema(): Options {
  return {
    ...defaultSchema,
    attributes: {
      ...defaultSchema.attributes,
      div: [
        ...(defaultSchema.attributes?.div ?? []),
        ['className', /^reusable-component(?:-(?:list|table|shape|overflow|instance-\d+))?$/],
      ],
    },
  }
}

export { componentDirectivePlugin }
