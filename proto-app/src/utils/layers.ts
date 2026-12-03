import { remapTargets } from './events'
import type { ProtoElement } from '../types'
import { duplicateElement } from '../data/defaults'

export type Placement = 'above' | 'inside' | 'below'
export function descendants(elements: ProtoElement[], ids: string[]) {
  const included = new Set(ids)
  function visit(id: string) {
    for (const child of elements) {
      if (child.parentId !== id || included.has(child.id)) continue
      included.add(child.id)
      visit(child.id)
    }
  }
  ids.forEach(visit)
  return elements.filter(el => included.has(el.id))
}

export function layerRows(elements: ProtoElement[]) {
  const rows: { el: ProtoElement; depth: number }[] = []
  function visit(parent: string | undefined, depth: number) {
    for (const el of elements.filter(item => item.parentId === parent).reverse()) {
      rows.push({ el, depth })
      visit(el.id, depth + 1)
    }
  }
  visit(undefined, 0)
  return rows
}

export function moveLayers(elements: ProtoElement[], ids: string[], target: ProtoElement, placement: Placement) {
  const moving = descendants(elements, ids)
  if (!moving.length || moving.includes(target)) return elements
  const movedIds = new Set(moving.map(el => el.id))
  for (const el of moving) {
    if (!el.parentId || !movedIds.has(el.parentId)) el.parentId = placement === 'inside' ? target.id : target.parentId
  }
  const rest = elements.filter(el => !movedIds.has(el.id))
  const siblings = descendants(rest, [target.id])
  const index = placement === 'below' ? rest.indexOf(target) : rest.indexOf(siblings[siblings.length - 1]) + 1
  rest.splice(index, 0, ...moving)
  return rest
}

export function copyLayers(elements: ProtoElement[], offset = 20) {
  const copies = elements.map(duplicateElement)
  const ids = new Map(elements.map((el, i) => [el.id, copies[i].id]))
  copies.forEach((el, i) => {
    remapTargets(el,ids)
    el.x = elements[i].x + offset
    el.y = elements[i].y + offset
    el.parentId = el.parentId ? ids.get(el.parentId) : undefined
  })
  return copies
}
