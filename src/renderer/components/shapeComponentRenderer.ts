import {
  getShapeComponentTextShapeId,
  shapeComponentCoordinateMin,
  shapeComponentCoordinateMax,
  shapeComponentRenderMax,
  shapeComponentHasOverflow,
  type ShapeComponent,
  type ShapeElement,
} from '../../project/domain/reusableComponent'

function renderShape(shape: ShapeElement): string {
  if (shape.type === 'rectangle') {
    return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="${shape.radius}" fill="${shape.fillColor}" fill-opacity="${shape.fillOpacity / 100}" opacity="${shape.opacity / 100}"/>`
  }
  return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${shape.strokeColor}" stroke-width="${shape.strokeWidth}" stroke-linecap="round" opacity="${shape.opacity / 100}"/>`
}

function renderShapeImage(component: ShapeComponent, excludedShapeId?: string): string {
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const shapes = component.shapes.filter((shape) => shape.id !== excludedShapeId)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${shapeComponentCoordinateMin} ${shapeComponentCoordinateMin} ${extent} ${extent}" preserveAspectRatio="none">${shapes.map(renderShape).join('')}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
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
  const textColorStyle = component.textColor ? `color:${component.textColor};` : ''
  const contentMinHeightPercent = Math.max(
    minHeightPercent,
    shapeComponentCoordinateMax,
    textShape ? textShape.y + textShape.height : 0,
  )
  const textContentStyle = textShape
    ? `${selector}>.reusable-component-text{position:absolute;left:${textShape.x}%;top:${textShape.y}%;width:max-content;height:auto;box-sizing:border-box;overflow-wrap:anywhere;padding:${paddingEm}em;background-color:${getFillColor(textShape)};border-radius:${textShape.radius}%;z-index:1}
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
): string {
  const textShapeId = getShapeComponentTextShapeId(component)
  const textShape = component.shapes.find(
    (shape): shape is Extract<ShapeElement, { type: 'rectangle' }> => (
      shape.id === textShapeId && shape.type === 'rectangle'
    ),
  )
  const image = renderShapeImage(component, textShape?.id)
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const textColorStyle = !textShape
    ? 'color:transparent;'
    : component.textColor ? `color:${component.textColor};` : ''
  const textContentStyle = textShape
    ? `${selector}>.reusable-component-text{position:relative;display:inline-block;vertical-align:baseline;z-index:1;margin-left:${textShape.x}cqw;margin-top:${textShape.y}cqh;width:max-content;height:auto;box-sizing:border-box;overflow-wrap:anywhere;padding:${component.layout.paddingEm}em;background-color:${getFillColor(textShape)};border-radius:${textShape.radius}%}`
    : ''
  const fallbackPadding = textShape ? '' : 'padding:0.1em 0.2em;'

  return `${selector}{position:relative;isolation:isolate;display:inline-block;box-sizing:border-box;${textColorStyle}vertical-align:baseline;overflow:visible;${fallbackPadding}}
${selector}::before{content:"";position:absolute;left:0;top:0;width:${extent}cqw;height:${extent}cqh;z-index:0;pointer-events:none;background-image:url("${image}");background-repeat:no-repeat;background-size:100% 100%}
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
