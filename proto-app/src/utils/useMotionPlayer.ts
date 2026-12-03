import { onBeforeUnmount, ref, shallowRef } from 'vue'
import type {
  InteractionSource,
  PlayAction,
  Property,
  Timeline,
  Track,
} from '../types'
import { lengthOf, sample } from './motion'
import { targetId } from './events'

type Pose = Partial<Record<Property, number>>
interface Run {
  target: string
  track: Track
  origin: number
  speed: number
  priority: number
  initial?: number
  finish: (ok: boolean) => void
}

export function useMotionPlayer(exists: (id: string) => boolean) {
  const poses = shallowRef<Record<string, Pose>>({})
  const runs = new Map<string, Run>()
  const time = ref(0),
    playing = ref(false)
  let clock: { origin: number; end: number; speed: number } | undefined
  let frame = 0
  function render(now: number) {
    const next = { ...poses.value }
    for (const [key, run] of runs) {
      const t = (now - run.origin) * run.speed
      next[run.target] = {
        ...next[run.target],
        [run.track.property]: sample(run.track.keys, t, run.initial),
      }
      if (t >= run.track.keys[run.track.keys.length - 1].time) {
        runs.delete(key)
        run.finish(true)
      }
    }
    poses.value = next
    if (clock) {
      time.value = Math.min(
        clock.end,
        Math.max(0, (now - clock.origin) * clock.speed),
      )
      if (time.value >= clock.end) {
        clock = undefined
        playing.value = false
      }
    }
    cancelAnimationFrame(frame)
    if (runs.size || clock) frame = requestAnimationFrame(render)
  }
  function reset() {
    cancelAnimationFrame(frame)
    for (const run of runs.values()) run.finish(false)
    runs.clear()
    clock = undefined
    playing.value = false
    time.value = 0
    poses.value = {}
  }
  function channels(t: Timeline, a: PlayAction, source: InteractionSource) {
    return t.tracks
      .map((track) => ({ track, target: targetId(track.slot, a, source) }))
      .filter((r) => r.track.keys.length && exists(r.target))
  }
  function play(
    t: Timeline,
    a: PlayAction,
    source: InteractionSource,
    offset = 0,
  ) {
    const now = performance.now()
    if (runs.size) render(now)
    const results = channels(t, a, source).map(
      ({ track, target }) =>
        new Promise<boolean>((finish) => {
          const key = target + ':' + track.property
          const current = runs.get(key)
          if (current && current.priority > a.priority) {
            finish(false)
            return
          }
          const initial = current
            ? poses.value[target]?.[track.property]
            : undefined
          current?.finish(false)
          runs.set(key, {
            target,
            track,
            initial,
            origin: now - offset / a.speed,
            speed: a.speed,
            priority: a.priority,
            finish,
          })
        }),
    )
    render(now)
    return Promise.all(results).then(
      (done) => done.length > 0 && done.every(Boolean),
    )
  }
  function audition(
    t: Timeline,
    a: PlayAction,
    source: InteractionSource,
    at: number,
    animate: boolean,
  ) {
    reset()
    time.value = at
    if (animate) {
      playing.value = true
      clock = {
        origin: performance.now() - at / a.speed,
        end: lengthOf(t),
        speed: a.speed,
      }
      void play(t, a, source, at)
    } else {
      const pose: Record<string, Pose> = {}
      for (const { track, target } of channels(t, a, source))
        pose[target] = {
          ...pose[target],
          [track.property]: sample(track.keys, at),
        }
      poses.value = pose
    }
  }
  function style(id: string) {
    const p = poses.value[id]
    if (!p) return {}
    return {
      opacity: p.opacity,
      translate: (p.x ?? 0) + 'px ' + (p.y ?? 0) + 'px',
      rotate: (p.rotation ?? 0) + 'deg',
      scale: p.scale,
    }
  }
  onBeforeUnmount(reset)
  return { time, playing, style, play, reset, audition }
}
