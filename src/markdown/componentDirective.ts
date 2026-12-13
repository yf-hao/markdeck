import { defaultSchema, type Options } from 'rehype-sanitize'
import type { Plugin } from 'unified'
import {
  getShapeComponentTextShapeId,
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

function setComponentProperties(
  node: NodeRecord,
  classNames: string[],
  elementName = 'div',
): void {
  const data = isNodeRecord(node.data) ? node.data : {}
  node.data = {
    ...data,
    hName: elementName,
    hProperties: { className: classNames },
  }
}

function wrapShapeComponentContent(node: NodeRecord, elementName = 'div'): void {
  const children = Array.isArray(node.children) ? node.children.filter(isNodeRecord) : []
  node.children = [{
    type: 'paragraph',
    data: {
      hName: elementName,
      hProperties: { className: ['reusable-component-text'] },
    },
    children,
  }]
}

function getComponentClasses(
  component: ReusableComponent,
  instanceClass: string,
  inline = false,
): string[] {
  const classNames = [
    'reusable-component',
    `reusable-component-${component.type}`,
    instanceClass,
  ]
  if (inline) classNames.push('reusable-component-inline')
  if (component.type === 'shape' && shapeComponentHasOverflow(component)) {
    classNames.push('reusable-component-overflow')
  }
  return classNames
}

function visitComponentNodes(value: unknown, context: ComponentDirectiveContext): void {
  if (!isNodeRecord(value)) return
  const isContainerComponent = value.type === 'containerDirective' && value.name === 'component'
  const isInlineShapeComponent = value.type === 'textDirective' && value.name === 'component'
  if (isContainerComponent || isInlineShapeComponent) {
    const componentId = getStringAttribute(value, 'id')
    const requestedType = getStringAttribute(value, 'type')
    const component = componentId ? context.components.get(componentId) : undefined
    const children = Array.isArray(value.children) ? value.children.filter(isNodeRecord) : []
    const hasExpectedContent = isInlineShapeComponent
      ? component?.type === 'shape' && children.length > 0
      : component?.type === 'list'
      ? children.some((child) => child.type === 'list')
      : component?.type === 'table'
        ? children.some((child) => child.type === 'table')
        : component?.type === 'shape'
          ? children.length > 0
          : false

    if (!componentId || !requestedType) {
      context.issues.push('组件指令缺少有效的 type 或 id，已使用默认样式。')
      setComponentProperties(value, ['reusable-component'], isInlineShapeComponent ? 'span' : 'div')
    } else if (!component) {
      context.issues.push(`找不到组件“${componentId}”，已使用默认样式。`)
      setComponentProperties(value, ['reusable-component'], isInlineShapeComponent ? 'span' : 'div')
    } else if (component.type !== requestedType || !hasExpectedContent) {
      context.issues.push(`组件“${component.name}”与内容类型不匹配，已使用默认样式。`)
      setComponentProperties(value, ['reusable-component'], isInlineShapeComponent ? 'span' : 'div')
    } else {
      const instanceClass = `reusable-component-instance-${context.instanceCounter.value++}`
      const selector = `.${instanceClass}`
      if (component.type === 'shape') {
        const hasTextShape = getShapeComponentTextShapeId(component) !== null
        if (!isInlineShapeComponent || hasTextShape) {
          wrapShapeComponentContent(value, isInlineShapeComponent ? 'span' : 'div')
        }
      }
      context.styles.push(isInlineShapeComponent
        ? renderComponentStyles(component, selector, undefined, undefined, true)
        : renderComponentStyles(component, selector))
      setComponentProperties(
        value,
        getComponentClasses(component, instanceClass, isInlineShapeComponent),
        isInlineShapeComponent ? 'span' : 'div',
      )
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
        ['className', /^reusable-component(?:-(?:list|table|shape|overflow|text|instance-\d+))?$/],
      ],
      span: [
        ...(defaultSchema.attributes?.span ?? []),
        ['className', /^reusable-component(?:-(?:list|table|shape|overflow|inline|text|instance-\d+))?$/],
      ],
    },
  }
}

export { componentDirectivePlugin }
