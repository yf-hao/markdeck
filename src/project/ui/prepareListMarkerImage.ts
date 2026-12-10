const MAX_FILE_SIZE = 5 * 1024 * 1024
const MAX_IMAGE_DIMENSION = 8192
const MAX_IMAGE_PIXELS = 16_000_000
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

const allowedAttributes: Record<string, ReadonlySet<string>> = {
  svg: new Set(['viewBox', 'width', 'height', 'preserveAspectRatio']),
  g: new Set(['id', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset']),
  path: new Set(['id', 'd', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset']),
  rect: new Set(['id', 'x', 'y', 'width', 'height', 'rx', 'ry', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity']),
  circle: new Set(['id', 'cx', 'cy', 'r', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity']),
  ellipse: new Set(['id', 'cx', 'cy', 'rx', 'ry', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity']),
  line: new Set(['id', 'x1', 'y1', 'x2', 'y2', 'transform', 'opacity', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity']),
  polyline: new Set(['id', 'points', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity']),
  polygon: new Set(['id', 'points', 'transform', 'opacity', 'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity']),
}

function isSafeSvgAttribute(name: string, value: string): boolean {
  if (name === 'id') return /^[a-zA-Z_][\w.-]*$/.test(value)
  if (['fill', 'stroke'].includes(name)) {
    return /^(?:none|currentColor|#[\da-f]{3,8}|[a-z]+)$/i.test(value)
  }
  if (name === 'd') return /^[\d.eE,+\-\sMmZzLlHhVvCcSsQqTtAa]*$/.test(value)
  if (name === 'points' || name === 'viewBox') return /^[\d.eE,+\-\s]*$/.test(value)
  if (name === 'transform') {
    return /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d.eE,+\-\s]*\)\s*)+$/.test(value)
  }
  if (name === 'preserveAspectRatio') return /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?:\s+(?:meet|slice))?)$/.test(value)
  if (name === 'width' || name === 'height') return /^\d+(?:\.\d+)?(?:px|%)?$/.test(value)
  return /^[\d.eE+\-\s]*$/.test(value)
}

export function normalizeSvgMarkup(source: string): string {
  let normalized = ''
  let cursor = 0

  while (cursor < source.length) {
    const tagStart = source.indexOf('<', cursor)
    if (tagStart < 0) {
      normalized += source.slice(cursor)
      break
    }

    if (source.startsWith('<!--', tagStart)) {
      const commentEnd = source.indexOf('-->', tagStart + 4)
      if (commentEnd < 0) {
        normalized += source.slice(cursor)
        break
      }
      normalized += source.slice(cursor, commentEnd + 3)
      cursor = commentEnd + 3
      continue
    }

    if (source.startsWith('<![CDATA[', tagStart)) {
      const cdataEnd = source.indexOf(']]>', tagStart + 9)
      if (cdataEnd < 0) {
        normalized += source.slice(cursor)
        break
      }
      normalized += source.slice(cursor, cdataEnd + 3)
      cursor = cdataEnd + 3
      continue
    }

    const isDoctype = source.slice(tagStart, tagStart + 9).toUpperCase() === '<!DOCTYPE' &&
      /\s/.test(source[tagStart + 9] ?? '')
    if (isDoctype) {
      let quote: '"' | "'" | null = null
      let subsetDepth = 0
      let doctypeEnd = -1

      for (let index = tagStart + 9; index < source.length; index += 1) {
        const character = source[index]
        if (quote) {
          if (character === quote) quote = null
          continue
        }
        if (character === '"' || character === "'") {
          quote = character
        } else if (character === '[') {
          subsetDepth += 1
        } else if (character === ']') {
          subsetDepth = Math.max(0, subsetDepth - 1)
        } else if (character === '>' && subsetDepth === 0) {
          doctypeEnd = index
          break
        }
      }

      if (doctypeEnd < 0) throw new Error('SVG 文档类型声明格式无效。')
      normalized += source.slice(cursor, tagStart)
      cursor = doctypeEnd + 1
      continue
    }

    normalized += source.slice(cursor, tagStart + 1)
    cursor = tagStart + 1
  }

  return normalized.replace(/&([A-Za-z][\w.-]*);/g, (reference, name: string) => (
    ['amp', 'lt', 'gt', 'quot', 'apos'].includes(name) ? reference : ''
  ))
}

function sanitizeSvg(source: string): string {
  const parsed = new DOMParser().parseFromString(normalizeSvgMarkup(source), 'image/svg+xml')
  const sourceRoot = parsed.documentElement
  if (sourceRoot.localName !== 'svg' || parsed.querySelector('parsererror')) {
    throw new Error('无法读取该 SVG 图片。')
  }

  const cleanDocument = document.implementation.createDocument(SVG_NAMESPACE, 'svg')
  const cleanRoot = cleanDocument.documentElement

  const copyElement = (sourceElement: Element, targetElement: Element) => {
    if (sourceElement.namespaceURI && sourceElement.namespaceURI !== SVG_NAMESPACE) return
    const tag = sourceElement.localName
    const attributes = allowedAttributes[tag]
    if (!attributes) return

    for (const attribute of Array.from(sourceElement.attributes)) {
      if (attribute.name === 'xmlns' && targetElement === cleanRoot) continue
      if (attribute.namespaceURI || !attributes.has(attribute.name) || !isSafeSvgAttribute(attribute.name, attribute.value)) continue
      targetElement.setAttribute(attribute.name, attribute.value)
    }

    for (const child of Array.from(sourceElement.children)) {
      if (child.namespaceURI && child.namespaceURI !== SVG_NAMESPACE) continue
      if (!allowedAttributes[child.localName]) continue
      const cleanChild = cleanDocument.createElementNS(SVG_NAMESPACE, child.localName)
      copyElement(child, cleanChild)
      targetElement.appendChild(cleanChild)
    }
  }

  copyElement(sourceRoot, cleanRoot)
  cleanRoot.setAttribute('xmlns', SVG_NAMESPACE)
  return new XMLSerializer().serializeToString(cleanRoot)
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function getRasterMimeType(file: File): 'image/png' | 'image/jpeg' | 'image/webp' | undefined {
  const type = file.type.toLowerCase()
  if (type === 'image/png' || (!type && /\.png$/i.test(file.name))) return 'image/png'
  if (type === 'image/jpeg' || type === 'image/jpg' || (!type && /\.(?:jpe?g)$/i.test(file.name))) return 'image/jpeg'
  if (type === 'image/webp' || (!type && /\.webp$/i.test(file.name))) return 'image/webp'
  return undefined
}

function hasExpectedRasterSignature(mime: string, bytes: Uint8Array): boolean {
  if (mime === 'image/png') return bytes.subarray(0, 8).join(',') === '137,80,78,71,13,10,26,10'
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
}

export async function prepareListMarkerImage(file: File): Promise<string> {
  if (file.size > MAX_FILE_SIZE) throw new Error('图片文件不能超过 5 MB。')

  const isSvg = file.type.toLowerCase() === 'image/svg+xml' || /\.svg$/i.test(file.name)
  if (isSvg) {
    const svg = sanitizeSvg(await file.text())
    const dataUrl = `data:image/svg+xml;base64,${toBase64(new TextEncoder().encode(svg))}`
    if (dataUrl.length > 7_000_000) throw new Error('图片文件不能超过 5 MB。')
    return dataUrl
  }

  const mime = getRasterMimeType(file)
  if (!mime) throw new Error('请选择 PNG、JPG、WebP 或 SVG 图片。')

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!hasExpectedRasterSignature(mime, bytes)) throw new Error('图片格式与文件内容不匹配。')

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('无法读取该图片，请尝试 PNG、JPG 或 WebP 格式。')
  }

  try {
    if (
      bitmap.width > MAX_IMAGE_DIMENSION ||
      bitmap.height > MAX_IMAGE_DIMENSION ||
      bitmap.width * bitmap.height > MAX_IMAGE_PIXELS
    ) {
      throw new Error('图片尺寸过大，请选择不超过 16 MP 的图片。')
    }
  } finally {
    bitmap.close()
  }

  return `data:${mime};base64,${toBase64(bytes)}`
}
