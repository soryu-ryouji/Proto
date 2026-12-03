import { createId } from '../data/defaults'
import type { Easing, MotionKey, Property, Timeline, Track } from '../types'

export const properties: Record<Property, string> = {
  opacity: '透明度',
  x: '水平偏移',
  y: '垂直偏移',
  scale: '缩放',
  rotation: '旋转角度',
}
export const easings: Record<Easing, string> = {
  linear: '线性',
  easeIn: '缓入',
  easeOut: '缓出',
  easeInOut: '缓入缓出',
}
export function baseValue(p: Property) {
  return p === 'opacity' || p === 'scale' ? 1 : 0
}
export function keyframe(
  time: number,
  value: number,
  easing: Easing = 'easeOut',
): MotionKey {
  return { id: createId(), time, value, easing }
}
export function track(
  slot: string,
  property: Property,
  start: number,
  end: number,
  delay = 0,
  duration = 200,
): Track {
  return {
    id: createId(),
    slot,
    property,
    keys: [keyframe(delay, start), keyframe(delay + duration, end)],
  }
}
export function timeline(name: string, tracks: Track[] = []): Timeline {
  return { id: createId(), name, tracks }
}
export function lengthOf(t: Timeline) {
  return Math.max(0, ...t.tracks.flatMap((tr) => tr.keys.map((k) => k.time)))
}
export function sample(keys: MotionKey[], time: number, initial?: number) {
  const first = keys[0]
  if (time <= first.time) return initial ?? first.value
  for (let i = 1; i < keys.length; i++) {
    const end = keys[i]
    if (time > end.time) continue
    const prev = keys[i - 1]
    const f = (time - prev.time) / Math.max(1, end.time - prev.time)
    const p =
      end.easing === 'linear'
        ? f
        : end.easing === 'easeIn'
          ? f * f
          : end.easing === 'easeOut'
            ? 1 - (1 - f) ** 2
            : f * f * (3 - 2 * f)
    const start = i === 1 ? (initial ?? prev.value) : prev.value
    return start + (end.value - start) * p
  }
  return keys[keys.length - 1].value
}
