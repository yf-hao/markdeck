import {
  getShapeComponentTextShapeId,
  shapeComponentCoordinateMin,
  shapeComponentCoordinateMax,
  shapeComponentRenderMax,
  shapeComponentHasOverflow,
  type ShapeComponent,
  type ShapeElement,
} from '../../project/domain/reusableComponent'

interface ShapeArtboardBounds {
  x: number
  y: number
  width: number
  height: number
}

function renderShape(shape: ShapeElement): string {
  if (shape.type === 'rectangle') {
    return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="${shape.radius}" fill="${shape.fillColor}" fill-opacity="${shape.fillOpacity / 100}" opacity="${shape.opacity / 100}"/>`
  }
  return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${shape.strokeColor}" stroke-width="${shape.strokeWidth}" stroke-linecap="round" opacity="${shape.opacity / 100}"/>`
}

function renderShapeImage(
  component: ShapeComponent,
  excludedShapeId?: string,
  bounds?: ShapeArtboardBounds,
): string {
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const viewBox = bounds ?? {
    x: shapeComponentCoordinateMin,
    y: shapeComponentCoordinateMin,
    width: extent,
    height: extent,
  }
  const shapes = component.shapes.filter((shape) => shape.id !== excludedShapeId)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}" preserveAspectRatio="none">${shapes.map(renderShape).join('')}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function getInlineArtboardBounds(
  shapes: ShapeElement[],
  textShapeId: string | null,
): ShapeArtboardBounds {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  const includeBounds = (left: number, top: number, right: number, bottom: number) => {
    minX = Math.min(minX, left)
    minY = Math.min(minY, top)
    maxX = Math.max(maxX, right)
    maxY = Math.max(maxY, bottom)
  }

  for (const shape of shapes) {
    if (shape.id === textShapeId) {
      if (shape.type === 'rectangle') includeBounds(shape.x, shape.y, shape.x + 1, shape.y + 1)
      continue
    }

    if (shape.type === 'rectangle') {
      includeBounds(shape.x, shape.y, shape.x + shape.width, shape.y + shape.height)
    } else {
      const strokeRadius = shape.strokeWidth / 2
      includeBounds(
        Math.min(shape.x1, shape.x2) - strokeRadius,
        Math.min(shape.y1, shape.y2) - strokeRadius,
        Math.max(shape.x1, shape.x2) + strokeRadius,
        Math.max(shape.y1, shape.y2) + strokeRadius,
      )
    }
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

function getFillColor(shape: ShapeElement & { type: 'rectangle' }): string {
  const red = Number.parseInt(shape.fillColor.slice(1, 3), 16)
  const green = Number.parseInt(shape.fillColor.slice(3, 5), 16)
  const blue = Number.parseInt(shape.fillColor.slice(5, 7), 16)
  const opacity = (shape.fillOpacity * shape.opacity) / 10_000
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`
}

export function renderShapeComponent(
  component: ShapeComponent,
  selector: string,
  textColorOverride?: string,
): string {
  const textShapeId = getShapeComponentTextShapeId(component)
  const textShape = component.shapes.find(
    (shape): shape is Extract<ShapeElement, { type: 'rectangle' }> => (
      shape.id === textShapeId && shape.type === 'rectangle'
    ),
  )
  const image = renderShapeImage(component, textShape?.id)
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const { widthPercent, minHeightPercent, paddingEm } = component.layout
  const overflowStyle = shapeComponentHasOverflow(component) ? ';overflow:visible' : ''
  const textColorStyle = textColorOverride
    ? `color:${textColorOverride} !important;`
    : component.textColor ? `color:${component.textColor};` : ''
  const contentMinHeightPercent = Math.max(
    minHeightPercent,
    shapeComponentCoordinateMax,
    textShape ? textShape.y + textShape.height : 0,
  )
  const textContentStyle = textShape
    ? `${selector}>.reusable-component-text{position:absolute;left:${textShape.x}%;top:${textShape.y}%;width:max-content;max-width:${textShape.width}%;height:auto;box-sizing:border-box;overflow-wrap:anywhere;padding:${paddingEm}em;background-color:${getFillColor(textShape)};border-radius:${textShape.radius}%;z-index:1}
${selector}>.reusable-component-text>*:first-child{margin-top:0}
${selector}>.reusable-component-text>*:last-child{margin-bottom:0}`
    : `${selector}>.reusable-component-text{display:none}`

  return `${selector}{position:relative;isolation:isolate;display:block;box-sizing:border-box;${textColorStyle}width:${widthPercent}%;min-height:${contentMinHeightPercent}%;padding:0${overflowStyle}}
${selector}::before{content:"";position:absolute;left:${shapeComponentCoordinateMin}%;top:${shapeComponentCoordinateMin}%;width:${extent}%;height:${extent}%;z-index:0;pointer-events:none;background-image:url("${image}");background-repeat:no-repeat;background-size:100% 100%}
${selector}>*{position:relative;z-index:1}
${textContentStyle}`
}

export function renderShapeComponentInline(
  component: ShapeComponent,
  selector: string,
  textColorOverride?: string,
): string {
  const textShapeId = getShapeComponentTextShapeId(component)
  const textShape = component.shapes.find(
    (shape): shape is Extract<ShapeElement, { type: 'rectangle' }> => (
      shape.id === textShapeId && shape.type === 'rectangle'
    ),
  )
  const bounds = getInlineArtboardBounds(component.shapes, textShape?.id ?? null)
  const image = renderShapeImage(component, textShape?.id, bounds)
  const textColorStyle = textColorOverride
    ? `color:${textColorOverride} !important;`
    : !textShape
    ? 'color:transparent;'
    : component.textColor ? `color:${component.textColor};` : ''
  const fallbackPadding = textShape ? '' : 'padding:0.1em 0.2em;'
  const textOffsetX = textShape ? Math.max(0, textShape.x - bounds.x) : 0
  const textOffsetY = textShape ? Math.max(0, textShape.y - bounds.y) : 0
  const inlinePadding = textShape
    ? `padding:${textOffsetY}cqh 0 0 ${textOffsetX}cqw;`
    : fallbackPadding
  const textContentStyle = textShape
    ? `${selector}>.reusable-component-text{position:relative;display:block;z-index:1;width:fit-content;max-width:100%;height:auto;box-sizing:border-box;padding:${component.layout.paddingEm}em;background-color:${getFillColor(textShape)};border-radius:${textShape.radius}%}`
    : ''

  return `${selector}{position:relative;isolation:isolate;display:inline-block;box-sizing:border-box;max-width:100%;${textColorStyle}overflow:visible;${inlinePadding}}
${selector}::before{content:"";position:absolute;left:0cqw;top:0cqh;width:${bounds.width}cqw;height:${bounds.height}cqh;z-index:0;pointer-events:none;background-image:url("${image}");background-repeat:no-repeat;background-size:100% 100%}
${selector}::after{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;outline:2px solid var(--theme-accent,#2874e8);outline-offset:3px;opacity:0}
${textContentStyle}`
}

export function renderShapeComponentDecoration(
  component: ShapeComponent,
  selector: string,
): string {
  const image = renderShapeImage(component)
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  return `${selector}{isolation:isolate}
${selector}::after{content:"";position:absolute;left:${shapeComponentCoordinateMin}%;top:${shapeComponentCoordinateMin}%;width:${extent}%;height:${extent}%;z-index:0;pointer-events:none;background-image:url("${image}");background-repeat:no-repeat;background-size:100% 100%}
${selector}>*{position:relative;z-index:1}`
}
