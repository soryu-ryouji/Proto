import type { CanvasSettings, Project, ProtoElement } from '../types'

export type CanvasSize = Pick<CanvasSettings, 'width' | 'height'>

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
    constraints: { ...element.constraints },
  }
  const deltaX = next.width - previous.width
  const deltaY = next.height - previous.height
  const scaleX = next.width / previous.width
  const scaleY = next.height / previous.height

  switch (result.constraints.horizontal) {
    case 'right':
      result.x += deltaX
      break
    case 'center':
      result.x += deltaX / 2
      break
    case 'stretch':
      result.width = Math.max(20, result.width + deltaX)
      break
    case 'scale':
      result.x *= scaleX
      result.width = Math.max(20, result.width * scaleX)
      break
    case 'left':
      break
  }

  switch (result.constraints.vertical) {
    case 'bottom':
      result.y += deltaY
      break
    case 'center':
      result.y += deltaY / 2
      break
    case 'stretch':
      result.height = Math.max(20, result.height + deltaY)
      break
    case 'scale':
      result.y *= scaleY
      result.height = Math.max(20, result.height * scaleY)
      break
    case 'top':
      break
  }

  return result
}

export function resizeElementsForCanvas(
  elements: ProtoElement[],
  previous: CanvasSize,
  next: CanvasSize,
): ProtoElement[] {
  return elements.map((element) => resizeElementForCanvas(element, previous, next))
}

export function projectWithCanvasSize(project: Project, width: number, height: number): Project {
  const previous = project.canvas
  const next = { ...previous, width, height }
  return {
    ...project,
    canvas: next,
    elements: resizeElementsForCanvas(project.elements, previous, next),
  }
}
