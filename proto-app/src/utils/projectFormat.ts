import { COMPONENT_TYPES } from '../data/defaults'
import { triggerNames } from './events'
import { properties, easings } from './motion'
import type { Project } from '../types'

type RecordValue = Record<string, unknown>
function record(value: unknown): value is RecordValue {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function identified(value: unknown): value is RecordValue & { id: string } {
  return record(value) && typeof value.id === 'string' && value.id.length > 0
}
function list(value: unknown, check: (item: RecordValue) => boolean) {
  if (!Array.isArray(value)) return false
  const ids = new Set<string>()
  return value.every((item) => {
    if (!identified(item) || ids.has(item.id) || !check(item)) return false
    ids.add(item.id)
    return true
  })
}
function bindings(source: RecordValue) {
  return (
    source.bindings == null ||
    list(
      source.bindings,
      (b) =>
        typeof b.trigger === 'string' &&
        Object.hasOwn(triggerNames, b.trigger) &&
        list(b.actions, (a) => {
          if (a.kind === 'back') return true
          if (a.kind === 'navigate') return typeof a.page === 'string'
          return (
            a.kind === 'play' &&
            typeof a.timeline === 'string' &&
            record(a.targets) &&
            Object.values(a.targets).every((v) => typeof v === 'string') &&
            Number.isFinite(a.speed) &&
            Number(a.speed) > 0 &&
            Number.isFinite(a.priority)
          )
        }),
    )
  )
}
function elements(value: unknown) {
  return list(value, (el) => {
    if (
      !COMPONENT_TYPES.some((c) => c.type === el.type) ||
      typeof el.text !== 'string' ||
      (el.name != null && typeof el.name !== 'string')
    )
      return false
    if (
      !['x', 'y', 'width', 'height', 'fontSize', 'borderRadius'].every((k) =>
        Number.isFinite(el[k]),
      )
    )
      return false
    const layout = el.layout
    if (!record(layout) || !record(layout.anchors)) return false
    const anchors = layout.anchors
    return (
      ['minX', 'maxX', 'minY', 'maxY'].every((k) =>
        Number.isFinite(anchors[k]),
      ) && bindings(el)
    )
  })
}
export function validProject(value: unknown): value is Project {
  if (
    !identified(value) ||
    typeof value.name !== 'string' ||
    !Array.isArray(value.pages) ||
    !value.pages.length
  )
    return false
  return (
    list(
      value.pages,
      (p) =>
        typeof p.name === 'string' &&
        record(p.canvas) &&
        Number.isFinite(p.canvas.width) &&
        Number.isFinite(p.canvas.height) &&
        Number(p.canvas.width) > 0 &&
        Number(p.canvas.height) > 0 &&
        elements(p.elements) &&
        bindings(p),
    ) &&
    value.pages.some((p) => p.id === value.startPage) &&
    list(
      value.components,
      (c) => typeof c.name === 'string' && elements(c.parts),
    ) &&
    (value.timelines == null ||
      list(
        value.timelines,
        (t) =>
          typeof t.name === 'string' &&
          list(
            t.tracks,
            (tr) =>
              typeof tr.slot === 'string' &&
              typeof tr.property === 'string' &&
              Object.hasOwn(properties, tr.property) &&
              Array.isArray(tr.keys) &&
              tr.keys.length > 0 &&
              list(
                tr.keys,
                (k) =>
                  Number.isFinite(k.time) &&
                  Number.isFinite(k.value) &&
                  typeof k.easing === 'string' &&
                  Object.hasOwn(easings, k.easing),
              ),
          ),
      ))
  )
}
