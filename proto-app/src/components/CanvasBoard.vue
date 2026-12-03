<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import AppIcon from './AppIcon.vue'


import { useMotionPlayer } from '../utils/useMotionPlayer'
import {createDispatcher,lineage} from '../utils/events'
import { descendants } from '../utils/layers'
import { isShape, COMPONENT_TYPES, VIEWPORTS } from '../data/defaults'
import type {
  AddComponentOptions,
  ComponentType,
  NormalizedAnchors,
  Page,
  ProtoElement,
  Trigger,
  InteractionSource,
  Timeline,
  PlayAction,
  UpdateElementPayload,
  ViewportName,
} from '../types'

const props = withDefaults(defineProps<{
  multi: string[]
  timelines: Timeline[]
  project: Page
  selectedId?: string | null
  preview?: boolean
  viewport?: ViewportName
}>(), {
  selectedId: null,
  preview: false,
  viewport: 'desktop',
})

const emit = defineEmits<{
  selection: [ids: string[]]
  translate: [ids: string[], dx: number, dy: number]
  libraryHover: [active: boolean]
  createComponent: []
  activate: [action?: string]
  select: [id: string | null, additive?: boolean]
  'update-element': [payload: UpdateElementPayload]
  add: [payload: AddComponentOptions]
  'update:viewport': [viewport: ViewportName]
}>()
const viewportElement = ref<HTMLElement | null>(null)
const artboardElement = ref<HTMLElement | null>(null)
const zoom = ref(0.8)
const drag = ref<{ ids: string[]; startX: number; startY: number; dx: number; dy: number; over: boolean } | null>(null)
const marquee = ref<{ x: number; y: number; endX: number; endY: number; initial: string[] } | null>(null)
const box = computed(() => {
  const m = marquee.value
  return m && { left: Math.min(m.x,m.endX), top: Math.min(m.y,m.endY), width: Math.abs(m.x-m.endX), height: Math.abs(m.y-m.endY) }
})
function boardPoint(event: PointerEvent) {
  const rect = artboardElement.value!.getBoundingClientRect()
  return { x:(event.clientX-rect.left)/zoom.value, y:(event.clientY-rect.top)/zoom.value }
}
function beginBox(event: PointerEvent) {
  if (props.preview || event.button !== 0) return
  artboardElement.value?.focus({preventScroll:true})
  const {x,y} = boardPoint(event)
  const initial = event.shiftKey ? [...props.multi] : []
  marquee.value = {x,y,endX:x,endY:y,initial}
  emit('selection', initial)
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function moveBox(event: PointerEvent) {
  const m = marquee.value
  if (!m) return
  const p = boardPoint(event)
  m.endX = p.x
  m.endY = p.y
  const b = box.value!
  const hits = props.project.elements.filter(el => el.x < b.left+b.width && el.x+el.width > b.left && el.y < b.top+b.height && el.y+el.height > b.top)
  emit('selection', [...new Set([...m.initial, ...hits.map(el=>el.id)])])
}
let resizeStart: { id: string; x: number; y: number; width: number; height: number } | null = null
function beginResize(event: PointerEvent, element: ProtoElement) {
  if (event.button !== 0 || props.preview) return
  resizeStart = { id: element.id, x: event.clientX, y: event.clientY, width: element.width, height: element.height }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function resize(event: PointerEvent) {
  if (!resizeStart) return
  emit('update-element', { id: resizeStart.id, patch: {
    width: resizeStart.width + (event.clientX - resizeStart.x) / zoom.value,
    height: resizeStart.height + (event.clientY - resizeStart.y) / zoom.value,
  } })
}
let resizeObserver: ResizeObserver | undefined
let anchorDragState: {
  axis: 'x' | 'y'
  edge: 'min' | 'max' | 'both'
} | null = null

type GuideLine = { x1: number; y1: number; x2: number; y2: number }
type AnchorHandle = {
  key: string
  axis: 'x' | 'y'
  edge: 'min' | 'max' | 'both'
  x: number
  y: number
}

const anchorGuides = computed(() => {
  const element = props.project.elements.find((item) => item.id === props.selectedId)
  const lines: GuideLine[] = []
  const handles: AnchorHandle[] = []
  if (!element || props.preview || element.layout.mode !== 'anchors') return { lines, handles }

  const { minX, minY, maxX, maxY } = element.layout.anchors
  const anchorLeft = minX * props.project.canvas.width
  const anchorRight = maxX * props.project.canvas.width
  const anchorTop = minY * props.project.canvas.height
  const anchorBottom = maxY * props.project.canvas.height
  const centerX = element.x + element.width / 2
  const centerY = element.y + element.height / 2

  if (minX === maxX) {
    lines.push({ x1: anchorLeft, y1: centerY, x2: centerX, y2: centerY })
    handles.push({ key: 'x-both', axis: 'x', edge: 'both', x: anchorLeft, y: centerY })
  } else {
    lines.push({ x1: anchorLeft, y1: centerY, x2: element.x, y2: centerY })
    lines.push({ x1: element.x + element.width, y1: centerY, x2: anchorRight, y2: centerY })
    handles.push({ key: 'x-min', axis: 'x', edge: 'min', x: anchorLeft, y: centerY })
    handles.push({ key: 'x-max', axis: 'x', edge: 'max', x: anchorRight, y: centerY })
  }

  if (minY === maxY) {
    lines.push({ x1: centerX, y1: anchorTop, x2: centerX, y2: centerY })
    handles.push({ key: 'y-both', axis: 'y', edge: 'both', x: centerX, y: anchorTop })
  } else {
    lines.push({ x1: centerX, y1: anchorTop, x2: centerX, y2: element.y })
    lines.push({ x1: centerX, y1: element.y + element.height, x2: centerX, y2: anchorBottom })
    handles.push({ key: 'y-min', axis: 'y', edge: 'min', x: centerX, y: anchorTop })
    handles.push({ key: 'y-max', axis: 'y', edge: 'max', x: centerX, y: anchorBottom })
  }

  for (const handle of handles) {
    handle.x = Math.max(10, Math.min(props.project.canvas.width - 10, handle.x))
    handle.y = Math.max(10, Math.min(props.project.canvas.height - 10, handle.y))
  }
  return { lines, handles }
})

const scaledSize = computed<CSSProperties>(() => ({
  width: `${props.project.canvas.width * zoom.value}px`,
  height: `${props.project.canvas.height * zoom.value}px`,
}))

const artboardStyle = computed<CSSProperties>(() => ({
  width: `${props.project.canvas.width}px`,
  height: `${props.project.canvas.height}px`,
  background: props.project.canvas.background,
  transform: `scale(${zoom.value})`,
}))

function elementStyle(element: ProtoElement, index: number): CSSProperties {
  return {
    left: `${element.x + (drag.value?.ids.includes(element.id) ? drag.value.dx : 0)}px`,
    top: `${element.y + (drag.value?.ids.includes(element.id) ? drag.value.dy : 0)}px`,
    width: `${element.width}px`,
    height: `${element.height}px`,
    zIndex: index + 1,
  }
}
function visualStyle(element: ProtoElement): CSSProperties {
  return {
    ...player.style(element.id),
    color: element.color,
    background: isShape(element.type) ? 'transparent' : element.background,
    borderRadius: `${element.borderRadius || 0}px`,
    fontSize: `${element.fontSize || 14}px`,
    textAlign: element.textAlign || 'left',
    border: element.type === 'input' ? `1px solid ${element.borderColor || '#cbd5e1'}` : undefined,
  }
}

function componentLabel(type: ComponentType): string {
  return COMPONENT_TYPES.find((item) => item.type === type)?.label || type
}

function selectElement(id: string | null): void {
  if (!props.preview) emit('select', id)
}

const timelineOpen = ref(false)
const player=useMotionPlayer(id=>props.project.elements.some(el=>el.id===id))
const dispatch=createDispatcher(()=>props.project,()=>props.timelines,player.play,target=>emit('activate',target))
function reset(){dispatch.reset();player.reset()}
function openTimeline(){timelineOpen.value=true;player.reset()}
function audition(t:Timeline,a:PlayAction,source:InteractionSource,at:number,animate:boolean){player.audition(t,a,source,at,animate)}
defineExpose({openTimeline,reset,audition})
function startPageMotion(){
  reset()
  if(props.preview)dispatch.dispatch([props.project],'pageenter')
}
watch(()=>props.preview,startPageMotion,{flush:'post'})
onMounted(startPageMotion)
onBeforeUnmount(dispatch.reset)
function hover(event:PointerEvent,el:ProtoElement,type:'pointerenter'|'pointerleave'){
  if(!props.preview||event.pointerType==='touch')return
  const other=event.relatedTarget instanceof Element?event.relatedTarget.closest<HTMLElement>('[data-layer-id]')?.dataset.layerId:undefined
  const shared=new Set(lineage(props.project.elements,other).map(item=>item.id))
  const crossed=lineage(props.project.elements,el.id).filter(item=>!shared.has(item.id))
  dispatch.dispatch(crossed,type,true)
}
let pressedPointer:number|undefined
function trigger(el:ProtoElement,type:Trigger){
  if(props.preview)dispatch.dispatch(lineage(props.project.elements,el.id),type)
}
function press(event: PointerEvent, el: ProtoElement) {
  if (!props.preview) return startDrag(event, el)
  if (event.button !== 0) return
  pressedPointer = event.pointerId
  trigger(el, 'pointerdown')
}
function release(event: PointerEvent, el: ProtoElement) {
  if (!props.preview) return stopDrag(event)
  if (event.button !== 0 || pressedPointer !== event.pointerId) return
  pressedPointer = undefined
  trigger(el, 'pointerup')
}
function keyboardClickable(el: ProtoElement) {
  return props.preview && el.type !== 'button' && el.type !== 'input' && lineage(props.project.elements,el.id).some(source=>dispatch.resolve(source,'click'))
}
function startDrag(event: PointerEvent, element: ProtoElement): void {
  if (props.preview || event.button !== 0) return
  event.preventDefault()
  artboardElement.value?.focus({preventScroll:true})
  if (event.shiftKey || event.ctrlKey || event.metaKey) {
    emit('select', element.id, true)
    return
  }
  const ids = props.multi.includes(element.id) ? props.multi : [element.id]
  if (!props.multi.includes(element.id)) selectElement(element.id)
  drag.value = {ids: descendants(props.project.elements, ids).map(el => el.id), startX:event.clientX, startY:event.clientY, dx:0, dy:0, over:false}
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveElement(event: PointerEvent) {
  const state = drag.value
  if (!state) return
  const over = Boolean(document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-component-drop]'))
  if (state.over !== over) emit('libraryHover', over)
  state.over = over
  const moving = props.project.elements.filter(el => state.ids.includes(el.id))
  const stationary = props.project.elements.filter(el => !state.ids.includes(el.id))
  function delta(axis: 'x'|'y', size: 'width'|'height', distance: number) {
    if (distance === 0) return 0
    const low = Math.min(...moving.map(el=>el[axis]))
    const high = Math.max(...moving.map(el=>el[axis]+el[size]))
    const offsets = stationary.flatMap(el=>[el[axis]-low,el[axis]+el[size]-high])
    const snap = offsets.reduce((best,n)=>Math.abs(n-distance)<Math.abs(best-distance)?n:best, Infinity)
    const value = !event.altKey && Math.abs(snap-distance)*zoom.value < 5 ? snap : distance
    return Math.round(Math.max(-low, Math.min(value, props.project.canvas[size]-high)))
  }
  state.dx = delta('x','width',(event.clientX-state.startX)/zoom.value)
  state.dy = delta('y','height',(event.clientY-state.startY)/zoom.value)
}
function stopDrag(event: PointerEvent) {
  const state = drag.value
  if (!state) return
  if (event.type !== 'pointercancel') {
    if (document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-component-drop]')) emit('createComponent')
    else if (state.dx || state.dy) emit('translate',state.ids,state.dx,state.dy)
  }
  emit('libraryHover',false)
  drag.value = null
}

function startAnchorDrag(
  event: PointerEvent,
  axis: 'x' | 'y',
  edge: 'min' | 'max' | 'both',
): void {
  if (props.preview || event.button !== 0) return
  event.preventDefault()
  anchorDragState = { axis, edge }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveAnchor(event: PointerEvent): void {
  if (!anchorDragState || !artboardElement.value || !props.selectedId) return
  const element = props.project.elements.find((item) => item.id === props.selectedId)
  if (!element) return

  const bounds = artboardElement.value.getBoundingClientRect()
  const { axis, edge } = anchorDragState
  const position = axis === 'x'
    ? (event.clientX - bounds.left) / bounds.width
    : (event.clientY - bounds.top) / bounds.height
  const ratio = Math.max(0, Math.min(1, position))
  const anchors: NormalizedAnchors = { ...element.layout.anchors }

  if (axis === 'x') {
    if (edge === 'both') {
      anchors.minX = ratio
      anchors.maxX = ratio
    } else if (edge === 'min') {
      anchors.minX = Math.min(ratio, anchors.maxX)
    } else {
      anchors.maxX = Math.max(ratio, anchors.minX)
    }
  } else {
    if (edge === 'both') {
      anchors.minY = ratio
      anchors.maxY = ratio
    } else if (edge === 'min') {
      anchors.minY = Math.min(ratio, anchors.maxY)
    } else {
      anchors.maxY = Math.max(ratio, anchors.minY)
    }
  }

  emit('update-element', {
    id: element.id,
    patch: {
      layout: {
        mode: 'anchors',
        anchors,
      },
    },
  })
}

function stopAnchorDrag(event: PointerEvent): void {
  if (!anchorDragState) return
  anchorDragState = null
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture(event.pointerId)) {
    target.releasePointerCapture(event.pointerId)
  }
}

function dropComponent(event: DragEvent): void {
  if (props.preview || !event.dataTransfer || !artboardElement.value) return
  const type = event.dataTransfer.getData('application/x-proto-component') || event.dataTransfer.getData('text/plain')
  const definition = COMPONENT_TYPES.find((item) => item.type === type)
  if (!definition) return
  const bounds = artboardElement.value.getBoundingClientRect()
  emit('add', {
    type: definition.type,
    x: (event.clientX - bounds.left) / zoom.value,
    y: (event.clientY - bounds.top) / zoom.value,
    centered: true,
  })
}

function changeViewport(key: string): void {
  if (key in VIEWPORTS) emit('update:viewport', key as ViewportName)
}

function changeZoom(amount: number): void {
  zoom.value = Math.max(0.25, Math.min(1.5, Math.round((zoom.value + amount) * 20) / 20))
}

async function fitZoom(): Promise<void> {
  await nextTick()
  if (!viewportElement.value) return
  const horizontalSpace = viewportElement.value.clientWidth - (props.preview ? 0 : 96)
  const verticalSpace = viewportElement.value.clientHeight - (props.preview ? 0 : 96)
  const nextZoom = Math.min(
    horizontalSpace / props.project.canvas.width,
    verticalSpace / props.project.canvas.height,
    1,
  )
  zoom.value = props.preview ? nextZoom : Math.max(0.25, Math.round(nextZoom * 20) / 20)
}

watch(
  () => [props.project.canvas.width, props.project.canvas.height, props.preview],
  fitZoom,
)

onMounted(() => {
  void fitZoom()
  if (viewportElement.value) {
    resizeObserver = new ResizeObserver(fitZoom)
    resizeObserver.observe(viewportElement.value)
  }
})

onBeforeUnmount(() => resizeObserver?.disconnect())
</script>

<template>
  <main class="canvas-panel" :class="{ 'is-preview': preview }">
    <div v-if="!preview" class="canvas-toolbar">
      <div class="device-switch" aria-label="设备尺寸">
        <button
          v-for="(preset, key) in VIEWPORTS"
          :key="key"
          type="button"
          :class="{ active: viewport === key }"
          :title="`${preset.label} ${preset.width} × ${preset.height}`"
          @click="changeViewport(key)"
        >
          <AppIcon :name="key === 'desktop' ? 'monitor' : key === 'tablet' ? 'tablet' : 'smartphone'" :size="16" />
          <span>{{ preset.label }}</span>
        </button>
      </div>

      <button class="timeline-toggle" :aria-expanded="timelineOpen" @click="timelineOpen=!timelineOpen; reset()">时间轴</button>
      <span class="canvas-size">{{ project.canvas.width }} × {{ project.canvas.height }}</span>

      <div class="zoom-control">
        <button type="button" title="缩小" :disabled="zoom <= 0.25" @click="changeZoom(-0.05)">
          <AppIcon name="minus" :size="15" />
        </button>
        <span>{{ Math.round(zoom * 100) }}%</span>
        <button type="button" title="放大" :disabled="zoom >= 1.5" @click="changeZoom(0.05)">
          <AppIcon name="plus" :size="15" />
        </button>
        <button class="fit-button" type="button" title="适应窗口" @click="fitZoom">
          <AppIcon name="fit" :size="15" />
        </button>
      </div>
    </div>

    <div ref="viewportElement" class="canvas-viewport" @pointerdown.self="selectElement(null)">
      <div class="artboard-scaler" :style="scaledSize">
        <div
          ref="artboardElement"
          :tabindex="preview ? undefined : -1"
          class="artboard"
          :class="{ 'preview-board': preview }"
          :style="artboardStyle"
          @dragover.prevent
          @drop.prevent="dropComponent"
          @pointerdown.self="beginBox" @pointermove="moveBox" @pointerup="marquee = null" @pointercancel="marquee = null"
        >
          <div
            v-for="(element, index) in project.elements"
            :key="element.id"
            class="canvas-element"
            :class="[`element-${element.type}`, { selected: multi.includes(element.id) && !preview }]"
            :style="elementStyle(element, index)"
             :role="keyboardClickable(element) ? 'button' : undefined"
            :tabindex="keyboardClickable(element) ? 0 : undefined"
            @keydown.enter.self="keyboardClickable(element) && trigger(element, 'click')"
            @keydown.space.self.prevent="keyboardClickable(element) && trigger(element, 'click')"
            :data-layer-id="element.id"
            @pointerenter="hover($event,element,'pointerenter')" @pointerleave="hover($event,element,'pointerleave')"
            @pointerdown.stop="press($event, element)"
            @pointermove="moveElement"
            @pointerup="release($event, element)"
            @pointercancel="pressedPointer = undefined; stopDrag($event)"
            @click.stop="trigger(element, 'click')"
          >
            <button v-if="selectedId === element.id && !preview" class="size-handle" aria-label="调整宽高"
              @pointerdown.stop.prevent="beginResize($event, element)" @pointermove.stop="resize"
              @pointerup.stop="resizeStart = null" @pointercancel.stop="resizeStart = null" />
            <span v-if="selectedId === element.id && !preview" class="selection-label">
              {{ element.name || componentLabel(element.type) }}
            </span>

            <div class="motion-visual" :style="visualStyle(element)">
              <div v-if="isShape(element.type)" class="shape-fill" :class="element.type" :style="{ background:element.background, borderRadius:element.type === 'ellipse' ? '50%' : element.borderRadius+'px' }" />
              <div v-else-if="element.type === 'text'" class="text-content">{{ element.text }}</div>

              <button v-else-if="element.type === 'button'" class="button-content" type="button" :tabindex="preview ? 0 : -1">
                {{ element.text }}
              </button>

              <input
                v-else-if="element.type === 'input'"
                class="input-content"
                type="text"
                :placeholder="element.text"
                :readonly="!preview"
                :tabindex="preview ? 0 : -1"
                :style="{ textAlign: element.textAlign }"
              />

              <div v-else-if="element.type === 'image'" class="image-content">
                <img v-if="element.src" :src="element.src" :alt="element.text" draggable="false" />
                <div v-else class="image-placeholder">
                  <AppIcon name="image" :size="30" :stroke-width="1.4" />
                  <span>{{ element.text }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="box" class="selection-box" :style="{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'}" />
          <template v-if="anchorGuides.handles.length && multi.length === 1 && !drag">
            <svg
              class="anchor-guides"
              :viewBox="`0 0 ${project.canvas.width} ${project.canvas.height}`"
              aria-hidden="true"
            >
              <line
                v-for="(line, index) in anchorGuides.lines"
                :key="index"
                :x1="line.x1"
                :y1="line.y1"
                :x2="line.x2"
                :y2="line.y2"
              />
            </svg>
            <button
              v-for="handle in anchorGuides.handles"
              :key="handle.key"
              class="anchor-handle"
              :class="{ vertical: handle.axis === 'y' }"
              :style="{ left: handle.x + 'px', top: handle.y + 'px' }"
              :data-anchor-handle="handle.key"
              type="button"
              title="拖动锚点"
              aria-label="拖动锚点"
              @pointerdown.stop="startAnchorDrag($event, handle.axis, handle.edge)"
              @pointermove="moveAnchor"
              @pointerup="stopAnchorDrag"
              @pointercancel="stopAnchorDrag"
              @click.stop
            ></button>
          </template>
        </div>
      </div>
    </div>

    <slot v-if="timelineOpen && !preview" name="timeline" :time="player.time.value" :playing="player.playing.value" />
    <div v-if="!preview" class="canvas-statusbar">
      <span v-if="preview"><span class="preview-dot"></span> 正在预览 {{ VIEWPORTS[viewport].label }}页面</span>
      <span v-else>拖动组件调整位置 · 右侧编辑属性</span>
      <span v-if="!preview"><kbd>Delete</kbd> 删除 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存</span>
      <span v-else>输入框可在预览中直接输入</span>
    </div>
  </main>
</template>

<style scoped>
.motion-visual {width:100%;height:100%;min-width:0}
.timeline-toggle {padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:white;color:var(--text-secondary);font:inherit;font-size:11px;white-space:nowrap}
.timeline-toggle[aria-expanded=true] {color:#007aff;background:#eef5ff}

.selection-box {position:absolute; z-index:2000; pointer-events:none; border:1px solid #007aff; background:rgb(0 122 255 / 12%)}
.shape-fill {width:100%;height:100%;pointer-events:none}
.triangle {clip-path:polygon(50% 0,100% 100%,0 100%)}
.artboard {touch-action:none}

.size-handle { position:absolute; z-index:2; right:0; bottom:0; width:10px; height:10px; padding:0; border:1px solid #0a84ff; border-radius:3px; background:white; cursor:nwse-resize; touch-action:none; }
.is-preview .canvas-viewport { padding: 0; }
.canvas-panel {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  background: #f2f4f7;
}

.canvas-toolbar {
  position: relative;
  z-index: 2;
  display: flex;
  height: 52px;
  flex: none;
  align-items: center;
  justify-content: space-between;
  padding: 0 18px;
  background: rgb(255 255 255 / 85%);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(8px);
}

.device-switch {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  background: #f1f3f6;
  border-radius: 7px;
}

.device-switch button {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  color: var(--text-light);
  background: transparent;
  border: 0;
  border-radius: 5px;
  font-size: 10px;
}

.device-switch button.active {
  color: var(--primary);
  background: #fff;
  box-shadow: 0 1px 3px rgb(15 23 42 / 10%);
}

.canvas-size {
  margin-inline: auto;
  color: var(--text-light);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 10px;
}

.zoom-control {
  display: flex;
  align-items: center;
  gap: 2px;
}

.zoom-control button {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  border-radius: 5px;
}

.zoom-control button:hover:not(:disabled) {
  background: #edf0f4;
}

.zoom-control button:disabled {
  opacity: 0.35;
}

.zoom-control span {
  width: 42px;
  color: var(--text-secondary);
  font-size: 10px;
  text-align: center;
}

.zoom-control .fit-button {
  margin-left: 5px;
  border-left: 1px solid var(--line);
  border-radius: 0 5px 5px 0;
}

.canvas-viewport {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  padding: 48px;
  overflow: auto;
  background-color: #f2f4f7;
  background-image: radial-gradient(#d4d9e0 0.7px, transparent 0.7px);
  background-size: 16px 16px;
}

.artboard-scaler {
  position: relative;
  flex: none;
  margin: auto;
}

.artboard {
  position: relative;
  overflow: hidden;
  box-shadow: 0 3px 8px rgb(15 23 42 / 6%), 0 18px 45px rgb(15 23 42 / 9%);
  transform-origin: top left;
  transition: width 0.2s, height 0.2s;
}

.canvas-element {
  position: absolute;
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  cursor: move;
  user-select: none;
}

.canvas-element:not(.element-button):not(.element-input):hover {
  outline: 1px dashed #a5b4fc;
  outline-offset: 2px;
}

.canvas-element.selected {
  outline: 1.5px solid #6366f1;
  outline-offset: 3px;
}

.selection-label {
  position: absolute;
  bottom: calc(100% + 6px);
  left: -4px;
  padding: 2px 5px;
  color: #fff;
  background: #6366f1;
  border-radius: 3px 3px 3px 0;
  font-size: 9px;
  line-height: 1.4;
  white-space: nowrap;
}

.text-content {
  display: flex;
  width: 100%;
  height: 100%;
  flex-direction: column;
  justify-content: center;
  overflow: hidden;
  line-height: 1.45;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.button-content {
  width: 100%;
  height: 100%;
  padding: 0 16px;
  overflow: hidden;
  color: inherit;
  background: transparent;
  border: 0;
  border-radius: inherit;
  font: inherit;
  font-weight: 600;
  text-align: inherit;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: inherit;
}

.input-content {
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0 13px;
  color: inherit;
  background: transparent;
  border: 0;
  border-radius: inherit;
  outline: none;
  font: inherit;
  cursor: inherit;
}

.input-content::placeholder {
  color: inherit;
  opacity: 0.73;
}

.image-content,
.image-placeholder {
  width: 100%;
  height: 100%;
}

.image-content {
  overflow: hidden;
  border-radius: inherit;
}

.image-content img {
  width: 100%;
  height: 100%;
  border-radius: inherit;
  object-fit: cover;
  pointer-events: none;
}

.image-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background-image:
    radial-gradient(ellipse at 12% 130%, color-mix(in srgb, currentColor 9%, transparent) 0 32%, transparent 32.5%),
    radial-gradient(ellipse at 88% 140%, color-mix(in srgb, currentColor 6%, transparent) 0 42%, transparent 42.5%);
  border-radius: inherit;
}

.anchor-guides {
  position: absolute;
  z-index: 999;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.anchor-guides line {
  stroke: #0a84ff;
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
  vector-effect: non-scaling-stroke;
  opacity: 0.72;
}

.anchor-handle {
  position: absolute;
  z-index: 1000;
  width: 14px;
  height: 14px;
  padding: 0;
  background: #0a84ff;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 1px 5px rgb(10 132 255 / 35%);
  cursor: ew-resize;
  touch-action: none;
  transform: translate(-50%, -50%);
}

.anchor-handle::before {
  position: absolute;
  content: '';
  inset: -6px;
  border-radius: 50%;
}

.anchor-handle.vertical {
  cursor: ns-resize;
}

.preview-board .canvas-element {
  cursor: default;
  outline: none !important;
}

.preview-board [role="button"],
.preview-board .element-button,
.preview-board .button-content {
  cursor: pointer;
}

.preview-board .element-input,
.preview-board .input-content {
  cursor: text;
  user-select: text;
}

.preview-board .button-content:hover {
  background: rgb(255 255 255 / 9%);
}

.preview-board .button-content:active {
  background: rgb(0 0 0 / 10%);
}

.preview-board .button-content:focus-visible,
.preview-board .input-content:focus-visible {
  outline: 2px solid #0066cc;
  outline-offset: 2px;
}

.canvas-statusbar {
  display: flex;
  height: 31px;
  flex: none;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  color: var(--text-light);
  background: #fff;
  border-top: 1px solid var(--line);
  font-size: 9px;
}

.canvas-statusbar > span {
  display: flex;
  align-items: center;
  gap: 4px;
}

kbd {
  padding: 1px 4px;
  color: #7c8492;
  background: #f5f6f8;
  border: 1px solid #e2e6ec;
  border-radius: 3px;
  font-family: inherit;
  font-size: 8px;
}

.preview-dot {
  width: 6px;
  height: 6px;
  margin-right: 3px;
  background: #22c55e;
  border-radius: 50%;
  box-shadow: 0 0 0 3px #dcfce7;
}

@media (max-width: 1100px) {
  .canvas-size {
    display: none;
  }

  .device-switch button span {
    display: none;
  }

  .canvas-viewport {
    padding: 32px;
  }
}
</style>
