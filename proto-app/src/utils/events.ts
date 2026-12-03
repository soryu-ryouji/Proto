import type {
  Action,
  Binding,
  EventType,
  InteractionSource,
  Page,
  PlayAction,
  ProtoElement,
  Timeline,
} from '../types'
import { createId } from '../data/defaults'

export const triggerNames: Record<EventType, string> = {
  pageenter: '页面进入',
  click: '点击',
  pointerdown: '指针按下',
  pointerup: '指针松开',
  pointerenter: '鼠标移入',
  pointerleave: '鼠标移出',
}
export function binding(trigger: EventType, actions: Action[] = []): Binding {
  return { id: createId(), trigger, actions }
}
export function playAction(
  timeline: Timeline,
  targets: Record<string, string> = {},
): PlayAction {
  return {
    id: createId(),
    kind: 'play',
    timeline: timeline.id,
    targets,
    wait: true,
    speed: 1,
    priority: 1,
  }
}
export function lineage(elements: ProtoElement[], id?: string) {
  const result: ProtoElement[] = []
  const seen = new Set<string>()
  while (id && !seen.has(id)) {
    const el = elements.find((item) => item.id === id)
    if (!el) break
    result.push(el)
    seen.add(id)
    id = el.parentId
  }
  return result
}
export function findBinding(
  source: InteractionSource,
  event: EventType,
  state: string,
  valid: (a: Action) => boolean,
) {
  const matches = (source.bindings || []).filter(
    (b) => b.trigger === event && (b.to || b.actions.some(valid)),
  )
  const explicit = matches.find((b) => b.from === state)
  return (
    explicit ||
    (source.disabledState === state ? undefined : matches.find((b) => !b.from))
  )
}
export function targetId(
  slot: string,
  action: PlayAction,
  source: InteractionSource,
) {
  return action.targets[slot] || (slot === 'self' ? source.id : '')
}
export function remapTargets(
  source: InteractionSource,
  ids: Map<string, string>,
) {
  for (const b of source.bindings || [])
    for (const a of b.actions) {
      if (a.kind === 'play')
        for (const [slot, id] of Object.entries(a.targets))
          a.targets[slot] = ids.get(id) || id
    }
}
export function replacePageTarget(
  source: InteractionSource,
  from: string,
  to: string,
) {
  for (const b of source.bindings || []) {
    b.actions = b.actions.filter((a) => {
      if (a.kind !== 'navigate' || a.page !== from) return true
      a.page = to
      return !!to
    })
  }
}
export function createDispatcher(
  page: () => Page,
  timelines: () => Timeline[],
  play: (
    timeline: Timeline,
    action: PlayAction,
    source: InteractionSource,
  ) => Promise<boolean>,
  navigate: (page: string) => void,
) {
  const states = new Map<string, string>()
  const executions = new Map<string, number>()
  let generation = 0
  function stateOf(source: InteractionSource) {
    return states.get(source.id) || source.initialState || '默认'
  }
  function resolve(source: InteractionSource, event: EventType) {
    return findBinding(
      source,
      event,
      stateOf(source),
      (a) =>
        a.kind === 'back' ||
        (a.kind === 'navigate'
          ? !!a.page
          : timelines().some(
              (t) =>
                t.id === a.timeline &&
                t.tracks.some(
                  (track) =>
                    track.keys.length &&
                    page().elements.some(
                      (el) => el.id === targetId(track.slot, a, source),
                    ),
                ),
            )),
    )
  }
  async function run(source: InteractionSource, b: Binding) {
    if (b.to) states.set(source.id, b.to)
    const epoch = generation
    const key = source.id + ':' + b.id
    const token = (executions.get(key) || 0) + 1
    executions.set(key, token)
    for (const a of b.actions) {
      if (epoch !== generation || executions.get(key) !== token) break
      if (a.kind === 'play') {
        const timeline = timelines().find((t) => t.id === a.timeline)
        if (!timeline) continue
        const finished = play(timeline, a, source)
        if (a.wait && !(await finished)) break
      } else if (a.kind === 'back' || a.page) {
        navigate(a.kind === 'back' ? 'back' : a.page)
        break
      }
    }
  }
  function dispatch(chain: InteractionSource[], event: EventType, all = false) {
    for (const source of chain) {
      const b = resolve(source, event)
      if (!b) {
        if (source.disabledState === stateOf(source)) break
        continue
      }
      void run(source, b)
      if (!all) break
    }
  }
  function reset() {
    generation++
    states.clear()
    executions.clear()
  }
  return { dispatch, resolve, reset }
}
