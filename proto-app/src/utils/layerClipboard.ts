import { createId } from '../data/defaults'
import type { Page, Project, ProtoElement } from '../types'
import { copyLayers, descendants } from './layers'
import { validProject } from './projectFormat'

export const layerMime = 'application/x-proto-layers'
interface LayerClipboard {
  version: 1
  id: string
  cut: boolean
  selection: string[]
  fragment: Project
}

export function captureLayers(
  project: Project,
  page: Page,
  selection: string[],
  cut = false,
): LayerClipboard {
  const layers = descendants(page.elements, selection)
  const componentIds = new Set(layers.map((el) => el.componentId))
  const components = project.components.filter((c) => componentIds.has(c.id))
  const timelineIds = new Set<string>()
  for (const el of [...layers, ...components.flatMap((c) => c.parts)]) {
    for (const binding of el.bindings || [])
      for (const action of binding.actions) {
        if (action.kind === 'play') timelineIds.add(action.timeline)
      }
  }
  return {
    version: 1,
    id: createId(),
    cut,
    selection: [...selection],
    fragment: {
      id: project.id,
      name: project.name,
      updatedAt: '',
      startPage: page.id,
      pages: [
        { id: page.id, name: page.name, canvas: page.canvas, elements: layers },
      ],
      components,
      timelines: project.timelines.filter((t) => timelineIds.has(t.id)),
    },
  }
}

export function readLayers(text: string): LayerClipboard | null {
  try {
    const data = JSON.parse(text)
    if (
      data?.version !== 1 ||
      typeof data.id !== 'string' ||
      typeof data.cut !== 'boolean' ||
      !Array.isArray(data.selection) ||
      !data.selection.every((id: unknown) => typeof id === 'string') ||
      !validProject(data.fragment) ||
      data.fragment.pages.length !== 1 ||
      !data.fragment.pages[0].elements.length
    )
      return null
    return data
  } catch {
    return null
  }
}

export function insertLayers(
  page: Page,
  source: ProtoElement[],
  selection: string[],
  offset: number,
  keepParents: boolean,
  restoreIds = false,
) {
  const copies: ProtoElement[] = restoreIds
    ? JSON.parse(JSON.stringify(source))
    : copyLayers(source, 0)
  const copiedIds = new Map(source.map((el, i) => [el.id, copies[i].id]))
  const existingIds = new Set(page.elements.map((el) => el.id))
  // Move the entire selection together, including when pasting into a smaller canvas.
  function shift(axis: 'x' | 'y', size: 'width' | 'height') {
    const min = Math.min(...source.map((el) => el[axis]))
    const max = Math.max(...source.map((el) => el[axis] + el[size]))
    return Math.max(-min, Math.min(offset, page.canvas[size] - max))
  }
  const dx = shift('x', 'width'),
    dy = shift('y', 'height')
  for (const [i, copy] of copies.entries()) {
    copy.x += dx
    copy.y += dy
    const parentId = source[i].parentId
    if (parentId && !copiedIds.has(parentId)) {
      copy.parentId =
        keepParents && existingIds.has(parentId) ? parentId : undefined
    }
  }
  // Insert a copied subtree above its siblings, keeping grouped drawing order contiguous.
  const newIds = new Set(copiedIds.values())
  for (const root of copies.filter(
    (el) => !el.parentId || !newIds.has(el.parentId),
  )) {
    const subtree = descendants(copies, [root.id])
    const siblings = root.parentId
      ? descendants(page.elements, [root.parentId])
      : []
    const last = siblings.at(-1)
    const index = last
      ? page.elements.findIndex((el) => el.id === last.id) + 1
      : page.elements.length
    page.elements.splice(index, 0, ...subtree)
  }
  return selection.flatMap((id) => copiedIds.get(id) || [])
}

export function pasteLayers(
  project: Project,
  page: Page,
  data: LayerClipboard,
  offset: number,
) {
  const { fragment } = data
  const source = fragment.pages[0]
  for (const component of fragment.components) {
    if (!project.components.some((c) => c.id === component.id))
      project.components.push(component)
  }
  for (const timeline of fragment.timelines || []) {
    if (!project.timelines.some((t) => t.id === timeline.id))
      project.timelines.push(timeline)
  }
  return insertLayers(
    page,
    source.elements,
    data.selection,
    offset,
    project.id === fragment.id && page.id === source.id,
    data.cut &&
      project.id === fragment.id &&
      source.elements.every(
        (el) =>
          !project.pages.some((p) =>
            p.elements.some((item) => item.id === el.id),
          ),
      ),
  )
}
