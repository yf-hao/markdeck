import {
  shapeComponentHasOverflow,
  shapeComponentCoordinateMin,
  shapeComponentRenderMax,
  type ShapeComponent,
  type ShapeElement,
} from '../../project/domain/reusableComponent'

function renderShape(shape: ShapeElement): string {
  if (shape.type === 'rectangle') {
    return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="${shape.radius}" fill="${shape.fillColor}" fill-opacity="${shape.fillOpacity / 100}" opacity="${shape.opacity / 100}"/>`
  }
  return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${shape.strokeColor}" stroke-width="${shape.strokeWidth}" stroke-linecap="round" opacity="${shape.opacity / 100}"/>`
}

function renderShapeImage(component: ShapeComponent): string {
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${shapeComponentCoordinateMin} ${shapeComponentCoordinateMin} ${extent} ${extent}" preserveAspectRatio="none">${component.shapes.map(renderShape).join('')}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function renderShapeComponent(
  component: ShapeComponent,
  selector: string,
): string {
  const image = renderShapeImage(component)
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const { widthPercent, minHeightPercent, paddingEm } = component.layout
  const overflowStyle = shapeComponentHasOverflow(component) ? ';overflow:visible' : ''
  const textColorStyle = component.textColor ? `color:${component.textColor};` : ''

  return `${selector}{position:relative;isolation:isolate;display:block;box-sizing:border-box;${textColorStyle}width:${widthPercent}%;min-height:${minHeightPercent}%;padding:${paddingEm}em${overflowStyle}}
${selector}::before{content:"";position:absolute;left:${shapeComponentCoordinateMin}%;top:${shapeComponentCoordinateMin}%;width:${extent}%;height:${extent}%;z-index:0;pointer-events:none;background-image:url("${image}");background-repeat:no-repeat;background-size:100% 100%}
${selector}>*{position:relative;z-index:1}
${selector}>:first-child{margin-top:0}
${selector}>:last-child{margin-bottom:0}`
}

export function renderShapeComponentInline(
  component: ShapeComponent,
  selector: string,
): string {
  const image = renderShapeImage(component)
  const textColorStyle = component.textColor ? `color:${component.textColor};` : ''
  return `${selector}{position:relative;isolation:isolate;display:inline-block;box-sizing:border-box;${textColorStyle}vertical-align:baseline;padding:0.1em 0.2em;background-image:url("${image}");background-repeat:no-repeat;background-position:left top;background-size:200% 200%}`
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
