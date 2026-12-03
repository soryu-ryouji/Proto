<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {layerName} from '../data/defaults'
import type {
  Timeline,
  PlayAction,
  InteractionSource,
  Page,
  Track,
  MotionKey,
  Property,
} from '../types'
import {
  properties,
  easings,
  baseValue,
  keyframe,
  lengthOf,
  sample,
  track,
} from '../utils/motion'
import { targetId } from '../utils/events'

const p = defineProps<{
  asset: Timeline
  action: PlayAction
  source: InteractionSource
  page: Page
  time: number
  playing: boolean
}>()
const emit = defineEmits<{
  change: []
  audition: [at: number, play: boolean]
  reset: []
}>()
const selected = ref<string[]>([])
const target = ref('')
const property = ref<Property>('opacity')
const span = computed(() =>
  Math.max(1000, Math.ceil((lengthOf(p.asset) + 200) / 500) * 500),
)
const current = computed(() =>
  p.asset.tracks
    .flatMap((t) => t.keys)
    .find((k) => selected.value.includes(k.id)),
)
const activeTrack = ref('')
const area = ref<HTMLElement | null>(null)
watch(
  () => p.asset.id,
  () => {
    selected.value = []
    activeTrack.value = ''
    emit('reset')
  },
)
function changed() {
  emit('reset')
  emit('change')
}
function addTrack() {
  const id = target.value || p.page.elements[0]?.id
  if (!id) return
  let slot = ['self', ...Object.keys(p.action.targets)].find(
    (name) => targetId(name, p.action, p.source) === id,
  )
  if (!slot) {
    let i = 1
    while (p.asset.tracks.some((t) => t.slot === '图层 ' + i)) i++
    slot = '图层 ' + i
    p.action.targets[slot] = id
  }
  const existing = p.asset.tracks.find(
    (t) => t.slot === slot && t.property === property.value,
  )
  if (existing) {
    activeTrack.value = existing.id
    selected.value = [existing.keys[0].id]
    return
  }
  const t = track(
    slot,
    property.value,
    baseValue(property.value),
    baseValue(property.value),
  )
  p.asset.tracks.push(t)
  activeTrack.value = t.id
  selected.value = [t.keys[0].id]
  changed()
}
function addKey(t: Track, at: number) {
  const time = Math.max(0, Math.round(at))
  let k = t.keys.find((k) => k.time === time)
  if (!k) {
    k = keyframe(
      time,
      t.keys.length ? sample(t.keys, time) : baseValue(t.property),
    )
    t.keys.push(k)
    sort(t)
    changed()
  }
  selected.value = [k.id]
  activeTrack.value = t.id
}
function sort(t: Track) {
  t.keys.sort((a, b) => a.time - b.time)
}
function deleteShortcut(event: KeyboardEvent) {
  if ((event.target as HTMLElement).closest('input,select,textarea')) return
  event.preventDefault()
  del()
}
function del() {
  for (const t of p.asset.tracks)
    t.keys = t.keys.filter((k) => !selected.value.includes(k.id))
  p.asset.tracks = p.asset.tracks.filter((t) => t.keys.length)
  selected.value = []
  changed()
}
function shift(ms: number) {
  if (!Number.isFinite(ms)) return
  const keys = p.asset.tracks
    .flatMap((t) => t.keys)
    .filter((k) => selected.value.includes(k.id))
  if (!keys.length) return
  const delta = Math.max(-Math.min(...keys.map((k) => k.time)), Math.round(ms))
  if (!delta) return
  for (const t of p.asset.tracks) {
    const untouched = t.keys.filter((k) => !selected.value.includes(k.id))
    if (
      t.keys.some(
        (k) =>
          selected.value.includes(k.id) &&
          untouched.some((other) => other.time === k.time + delta),
      )
    )
      return
  }
  keys.forEach((k) => (k.time += delta))
  p.asset.tracks.forEach(sort)
  changed()
}
const drag = ref<{
  x: number
  ratio: number
  delta: number
  anchor: number
} | null>(null)
function begin(e: PointerEvent, t: Track, k: MotionKey) {
  if (e.button !== 0) return
  if (e.shiftKey)
    selected.value = selected.value.includes(k.id)
      ? selected.value.filter((id) => id !== k.id)
      : [...selected.value, k.id]
  else if (!selected.value.includes(k.id)) selected.value = [k.id]
  activeTrack.value = t.id
  const button = e.currentTarget as HTMLElement
  drag.value = {
    x: e.clientX,
    ratio: span.value / button.parentElement!.clientWidth,
    delta: 0,
    anchor: k.time,
  }
  button.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d) return
  let delta = Math.round(((e.clientX - d.x) * d.ratio) / 10) * 10
  const neighbors = [
    0,
    ...p.asset.tracks
      .flatMap((t) => t.keys)
      .filter((k) => !selected.value.includes(k.id))
      .map((k) => k.time),
  ]
  const snap = neighbors.reduce((a, b) =>
    Math.abs(a - d.anchor - delta) < Math.abs(b - d.anchor - delta) ? a : b,
  )
  if (!e.altKey && Math.abs(snap - d.anchor - delta) < 5 * d.ratio)
    delta = snap - d.anchor
  d.delta = delta
}
function finish() {
  if (drag.value) shift(drag.value.delta)
  drag.value = null
}
const box = ref<{
  x: number
  y: number
  left: number
  top: number
  width: number
  height: number
} | null>(null)
function boxStart(e: PointerEvent) {
  if (e.button !== 0) return
  const rect = area.value!.getBoundingClientRect()
  const x = e.clientX - rect.left,
    y = e.clientY - rect.top
  box.value = { x, y, left: x, top: y, width: 0, height: 0 }
  selected.value = []
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function boxMove(e: PointerEvent) {
  const b = box.value
  if (!b) return
  const rect = area.value!.getBoundingClientRect()
  const x = e.clientX - rect.left,
    y = e.clientY - rect.top
  b.left = Math.min(b.x, x)
  b.top = Math.min(b.y, y)
  b.width = Math.abs(b.x - x)
  b.height = Math.abs(b.y - y)
  selected.value = Array.from(
    area.value!.querySelectorAll<HTMLElement>('[data-key]'),
  )
    .filter((node) => {
      const r = node.getBoundingClientRect(),
        cx = r.left + r.width / 2 - rect.left,
        cy = r.top + r.height / 2 - rect.top
      return (
        cx >= b.left &&
        cx <= b.left + b.width &&
        cy >= b.top &&
        cy <= b.top + b.height
      )
    })
    .map((node) => node.dataset.key!)
}
function value(e: Event) {
  return (e.target as HTMLInputElement).value
}
function updateValue(e: Event) {
  const n = (e.target as HTMLInputElement).valueAsNumber
  if (!Number.isFinite(n)) return
  for (const t of p.asset.tracks)
    for (const k of t.keys) if (selected.value.includes(k.id)) k.value = n
  changed()
}
</script>
<template>
  <section
    class="timeline"
    aria-label="动画时间轴"
    @keydown.delete.stop="deleteShortcut"
    @keydown.backspace.stop="deleteShortcut"
  >
    <header>
      <input aria-label="动画名称" v-model="asset.name" @change="changed" />
      <button
        @click="emit('audition', time >= lengthOf(asset) ? 0 : time, !playing)"
      >
        {{ playing ? '暂停' : '播放' }}
      </button>
      <button @click="emit('reset')">复位</button
      ><output>{{ Math.round(time) }} ms</output>
    </header>
    <div class="tools">
      <select aria-label="轨道对象" v-model="target">
        <option value="">选择图层</option>
        <option v-for="el in page.elements" :value="el.id" :key="el.id">
          {{ layerName(el) }}
        </option>
      </select>
      <select aria-label="轨道属性" v-model="property">
        <option v-for="(name, k) in properties" :key="k" :value="k">
          {{ name }}
        </option>
      </select>
      <button @click="addTrack">＋ 轨道</button>
    </div>
    <div class="row">
      <span>播放位置</span
      ><input
        aria-label="播放位置"
        type="range"
        min="0"
        :max="span"
        :value="time"
        @input="emit('audition', Number(value($event)), false)"
      />
    </div>
    <div class="row">
      <span></span>
      <div class="ruler">
        <small v-for="i in 5" :key="i"
          >{{ (((i - 1) * span) / 4000).toFixed(2) }}s</small
        >
      </div>
    </div>
    <div
      class="tracks"
      ref="area"
      @pointermove="boxMove"
      @pointerup="box = null"
      @pointercancel="box = null"
    >
      <div class="row" v-for="t in asset.tracks" :key="t.id">
        <div class="target">
          <input
            class="slot-name"
            aria-label="目标槽名称"
            :value="
              asset.slotNames?.[t.slot] || (t.slot === 'self' ? '自身' : t.slot)
            "
            @change="
              ($event) => {
                ;(asset.slotNames ??= {})[t.slot] = value($event)
                changed()
              }
            "
          />
          <select
            :aria-label="'绑定目标 ' + t.slot"
            :value="targetId(t.slot, action, source)"
            @change="
              ($event) => {
                action.targets[t.slot] = value($event)
                changed()
              }
            "
          >
            <option
              v-if="
                !page.elements.some(
                  (el) => el.id === targetId(t.slot, action, source),
                )
              "
              :value="targetId(t.slot, action, source)"
            >
              缺失目标
            </option>
            <option v-for="el in page.elements" :value="el.id" :key="el.id">
              {{ layerName(el) }}
            </option>
          </select>
          <button
            @click="
              () => {
                activeTrack = t.id
                selected = [t.keys[0].id]
              }
            "
          >
            {{ properties[t.property] }}
          </button>
        </div>
        <div
          class="lane"
          @pointerdown.self="
            ($event) => {
              activeTrack = t.id
              boxStart($event)
            }
          "
          @dblclick.self="
            ($event) => {
              addKey(
                t,
                ($event.offsetX / ($event.target as HTMLElement).clientWidth) *
                  span,
              )
            }
          "
        >
          <i
            class="playhead"
            :style="{ left: Math.min(100, (100 * time) / span) + '%' }"
            aria-hidden="true"
          ></i>
          <button
            v-for="k in t.keys"
            :key="k.id"
            :data-key="k.id"
            :aria-label="properties[t.property] + ' ' + k.time + ' ms'"
            :class="{ active: selected.includes(k.id) }"
            :style="{
              left:
                'clamp(6px,' +
                (100 *
                  Math.max(
                    0,
                    k.time + (drag && selected.includes(k.id) ? drag.delta : 0),
                  )) /
                  span +
                '%,calc(100% - 6px))',
            }"
            @focus="activeTrack = t.id"
            @keydown.enter="selected = [k.id]"
            @pointerdown.stop="begin($event, t, k)"
            @pointermove.stop="move"
            @pointerup.stop="finish"
            @pointercancel="drag = null"
          ></button>
        </div>
      </div>
      <div
        v-if="box"
        class="box"
        :style="{
          left: box.left + 'px',
          top: box.top + 'px',
          width: box.width + 'px',
          height: box.height + 'px',
        }"
      ></div>
    </div>
    <footer>
      <button
        :disabled="!asset.tracks.length"
        @click="
          () => {
            addKey(
              asset.tracks.find((t) => t.id === activeTrack) || asset.tracks[0],
              time,
            )
          }
        "
      >
        ＋ 关键帧
      </button>
      <template v-if="current"
        ><label
          >时间 ms
          <input
            aria-label="关键帧时间"
            type="number"
            min="0"
            :value="current.time"
            @change="shift(Number(value($event)) - current.time)"
        /></label>
        <label
          >值
          <input
            type="number"
            step="any"
            :value="current.value"
            @change="updateValue"
        /></label>
        <select
          aria-label="缓动"
          :value="current.easing"
          @change="
            ($event) => {
              asset.tracks.forEach((t) =>
                t.keys
                  .filter((k) => selected.includes(k.id))
                  .forEach(
                    (k) => (k.easing = value($event) as MotionKey['easing']),
                  ),
              )
              changed()
            }
          "
        >
          <option v-for="(name, k) in easings" :key="k" :value="k">
            {{ name }}
          </option>
        </select>
        <button @click="del">删除帧</button></template
      >
    </footer>
  </section>
</template>
<style scoped>
.playhead {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: #ff453a;
  pointer-events: none;
}
.target .slot-name {
  width: 100%;
  font-size: 10px;
  background: transparent;
  color: var(--text-secondary);
  border-color: transparent;
}
.target .slot-name:focus {
  border-color: var(--line);
}

.timeline {
  padding: 10px 14px;
  background: white;
  border-top: 1px solid var(--line);
  max-height: 45%;
  overflow: auto;
  font-size: 11px;
}
header,
footer,
.tools,
.ruler,
.target {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
header input {
  margin-right: auto;
}
header output {
  font-variant-numeric: tabular-nums;
}
input,
button,
select {
  min-width: 0;
  max-width: 100%;
  font: inherit;
  color: inherit;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: #fafafa;
  padding: 4px;
}
.tools,
footer {
  margin: 6px 0;
}
.tools select {
  max-width: 34%;
}
footer input {
  width: 55px;
}
.row {
  display: grid;
  grid-template-columns: minmax(80px, 26%) 1fr;
  gap: 8px;
  align-items: center;
  margin: 4px 0;
}
.target > * {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.target select {
  width: 100%;
}
.ruler {
  justify-content: space-between;
  color: var(--text-light);
}
.tracks,
.lane {
  position: relative;
}
.lane {
  height: 24px;
  background: #f0f3f8;
  border-radius: 4px;
  touch-action: none;
}
.lane button {
  position: absolute;
  top: 7px;
  width: 10px;
  height: 10px;
  padding: 0;
  transform: translateX(-50%) rotate(45deg);
  border-radius: 2px;
  background: #8baacc;
  touch-action: none;
  cursor: grab;
}
.lane button.active {
  background: #007aff;
}
.box {
  position: absolute;
  pointer-events: none;
  border: 1px solid #007aff;
  background: rgb(0 122 255 / 12%);
}
</style>
