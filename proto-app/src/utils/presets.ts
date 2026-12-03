import type { InteractionSource, Page, ProtoElement, Timeline } from '../types'
import { binding, playAction } from './events'
import { timeline, track } from './motion'

export function staggerEntrance(
  page: Page,
  items: ProtoElement[],
  library: Timeline[],
  interval = 80,
) {
  const t = timeline('依次淡入')
  const a = playAction(t)
  items.forEach((el, i) => {
    const slot = '图层 ' + (i + 1)
    a.targets[slot] = el.id
    t.tracks.push(track(slot, 'opacity', 0, 1, i * interval, 320))
  })
  const b =
    page.bindings?.find((item) => item.trigger === 'pageenter') ||
    binding('pageenter')
  if (!page.bindings?.includes(b)) (page.bindings ??= []).push(b)
  const existing = b.actions.find(
    (item) =>
      item.kind === 'play' &&
      item.preset === 'entrance' &&
      Object.keys(item.targets).length === items.length &&
      items.every((el, i) => item.targets['图层 ' + (i + 1)] === el.id),
  )
  if (existing?.kind === 'play') {
    const shared = library.find((asset) => asset.id === existing.timeline)
    if (shared) {
      for (const [i, item] of items.entries()) {
        const row = shared.tracks.find(
          (row) =>
            row.property === 'opacity' &&
            existing.targets[row.slot] === item.id,
        )
        if (row?.keys.length) {
          const delta = i * interval - row.keys[0].time
          row.keys.forEach((key) => (key.time += delta))
        }
      }
      return { source: page, b, a: existing }
    }
  }
  library.push(t)
  a.preset = 'entrance'
  a.wait = false
  b.actions.unshift(a)
  return { source: page, b, a }
}
export function hoverPreset(
  source: InteractionSource,
  library: Timeline[],
  scale: number,
  enterMs: number,
  exitMs: number,
  button = false,
) {
  const enter = timeline('悬停放大', [
    track('self', 'scale', 1, scale, 0, enterMs),
  ])
  const leave = timeline('恢复大小', [
    track('self', 'scale', scale, 1, 0, exitMs),
  ])

  const actions = (source.bindings ??= [])
  function add(
    event: 'pointerenter' | 'pointerleave' | 'pointerdown' | 'pointerup',
    t: Timeline,
    from?: string,
    to?: string,
  ) {
    let b = actions.find((row) => row.trigger === event && row.from === from)
    if (!b) {
      b = binding(event)
      actions.push(b)
    }
    b.from = from
    b.to = to
    const role =
      t === enter ? 'hover-in' : t === leave ? 'hover-out' : 'button-down'
    const existing = b.actions.find(
      (action) => action.kind === 'play' && action.preset === role,
    )
    if (existing?.kind === 'play') {
      const shared = library.find((item) => item.id === existing.timeline)
      if (shared) {
        const scaleTrack = shared.tracks.find(
          (item) => item.slot === 'self' && item.property === 'scale',
        )
        if (scaleTrack) scaleTrack.keys = t.tracks[0].keys
        else shared.tracks.push(t.tracks[0])
        return { source, b, a: existing }
      }
    }
    if (!library.some((item) => item.id === t.id)) library.push(t)
    const a = playAction(t)
    a.preset = role
    b.actions.unshift(a)
    return { source, b, a }
  }
  if (!button) {
    const focus = add('pointerenter', enter)
    add('pointerleave', leave)
    return focus
  }
  source.initialState = '默认'
  source.disabledState = '禁用'
  const press = timeline('按压', [track('self', 'scale', scale, 0.96, 0, 90)])

  const focus = add('pointerenter', enter, '默认', '悬停')
  add('pointerleave', leave, '悬停', '默认')
  add('pointerdown', press, '悬停', '按下')
  add('pointerdown', press, '默认', '按下')
  add('pointerleave', leave, '按下', '默认')
  add('pointerup', enter, '按下', '悬停')
  return focus
}
