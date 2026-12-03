import type {
  CanvasSettings,
  ElementPatch,
  Page,
  ProtoElement,
} from '../types'

export type CanvasSize = Pick<CanvasSettings, 'width' | 'height'>
export type LayoutOffsetField = 'x' | 'y' | 'width' | 'height' | 'left' | 'right' | 'top' | 'bottom'

export function resizeElementForCanvas(
  element: ProtoElement,
  previous: CanvasSize,
  next: CanvasSize,
): ProtoElement {
  if (previous.width <= 0 || previous.height <= 0) {
    throw new Error('原画布尺寸必须大于 0。')
  }

  const result: ProtoElement = {
    ...element,
    layout: {
      ...element.layout,
      anchors: { ...element.layout.anchors },
    },
  }
  const scaleX = next.width / previous.width
  const scaleY = next.height / previous.height

  if (result.layout.mode === 'scale') {
    result.x *= scaleX
    result.y *= scaleY
    result.width = Math.max(20, result.width * scaleX)
    result.height = Math.max(element.type === 'line' ? 1 : 20, result.height * scaleY)
    return result
  }

  const { minX, minY, maxX, maxY } = result.layout.anchors
  const left = result.x - previous.width * minX
  const right = result.x + result.width - previous.width * maxX
  const top = result.y - previous.height * minY
  const bottom = result.y + result.height - previous.height * maxY

  result.x = next.width * minX + left
  result.y = next.height * minY + top
  result.width = Math.max(20, next.width * maxX + right - result.x)
  result.height = Math.max(element.type === 'line' ? 1 : 20, next.height * maxY + bottom - result.y)
  return result
}

export function resizeElementsForCanvas(
  elements: ProtoElement[],
  previous: CanvasSize,
  next: CanvasSize,
): ProtoElement[] {
  return elements.map((element) => resizeElementForCanvas(element, previous, next))
}

export function pageWithCanvasSize(project: Page, width: number, height: number): Page {
  const previous = project.canvas
  const next = { ...previous, width, height }
  return {
    ...project,
    canvas: next,
    elements: resizeElementsForCanvas(project.elements, previous, next),
  }
}

export function layoutFieldValue(
  element: ProtoElement,
  canvas: CanvasSize,
  field: LayoutOffsetField,
): number {
  const { minX, minY, maxX, maxY } = element.layout.anchors
  switch (field) {
    case 'x':
    case 'left':
      return element.x - canvas.width * minX
    case 'y':
    case 'top':
      return element.y - canvas.height * minY
    case 'right':
      return canvas.width * maxX - element.x - element.width
    case 'bottom':
      return canvas.height * maxY - element.y - element.height
    case 'width':
      return element.width
    case 'height':
      return element.height
  }
}

export function patchLayoutField(
  element: ProtoElement,
  canvas: CanvasSize,
  field: LayoutOffsetField,
  value: number,
): ElementPatch {
  const { minX, minY, maxX, maxY } = element.layout.anchors
  switch (field) {
    case 'x':
      return { x: canvas.width * minX + value }
    case 'y':
      return { y: canvas.height * minY + value }
    case 'width':
      return { width: value }
    case 'height':
      return { height: value }
    case 'left': {
      const x = canvas.width * minX + value
      const right = layoutFieldValue(element, canvas, 'right')
      return { x, width: canvas.width * maxX - right - x }
    }
    case 'right':
      return { width: canvas.width * maxX - value - element.x }
    case 'top': {
      const y = canvas.height * minY + value
      const bottom = layoutFieldValue(element, canvas, 'bottom')
      return { y, height: canvas.height * maxY - bottom - y }
    }
    case 'bottom':
      return { height: canvas.height * maxY - value - element.y }
  }
}
