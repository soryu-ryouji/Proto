<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import AppIcon from './AppIcon.vue'
import { COMPONENT_TYPES, VIEWPORTS } from '../data/defaults'
import type {
  AddComponentOptions,
  ComponentType,
  NormalizedAnchors,
  Project,
  ProtoElement,
  UpdateElementPayload,
  ViewportName,
} from '../types'

const props = withDefaults(defineProps<{
  project: Project
  selectedId?: string | null
  preview?: boolean
  viewport?: ViewportName
}>(), {
  selectedId: null,
  preview: false,
  viewport: 'desktop',
})

const emit = defineEmits<{
  select: [id: string | null]
  'update-element': [payload: UpdateElementPayload]
  add: [payload: AddComponentOptions]
  'update:viewport': [viewport: ViewportName]
}>()
const viewportElement = ref<HTMLElement | null>(null)
const artboardElement = ref<HTMLElement | null>(null)
const zoom = ref(0.8)
let dragState: {
  id: string
  startX: number
  startY: number
  originX: number
  originY: number
} | null = null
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
    left: `${element.x}px`,
    top: `${element.y}px`,
    width: `${element.width}px`,
    height: `${element.height}px`,
    color: element.color,
    background: element.background,
    borderRadius: `${element.borderRadius || 0}px`,
    fontSize: `${element.fontSize || 14}px`,
    textAlign: element.textAlign || 'left',
    border: element.type === 'input' ? `1px solid ${element.borderColor || '#cbd5e1'}` : undefined,
    zIndex: index + 1,
  }
}

function componentLabel(type: ComponentType): string {
  return COMPONENT_TYPES.find((item) => item.type === type)?.label || type
}

function selectElement(id: string | null): void {
  if (!props.preview) emit('select', id)
}

function startDrag(event: PointerEvent, element: ProtoElement): void {
  if (props.preview || event.button !== 0) return
  event.preventDefault()
  selectElement(element.id)
  dragState = {
    id: element.id,
    startX: event.clientX,
    startY: event.clientY,
    originX: element.x,
    originY: element.y,
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveElement(event: PointerEvent): void {
  if (!dragState || props.preview) return
  const element = props.project.elements.find((item) => item.id === dragState?.id)
  if (!element || !dragState) return

  const x = dragState.originX + (event.clientX - dragState.startX) / zoom.value
  const y = dragState.originY + (event.clientY - dragState.startY) / zoom.value
  emit('update-element', {
    id: element.id,
    patch: {
      x: Math.max(0, Math.min(x, props.project.canvas.width - element.width)),
      y: Math.max(0, Math.min(y, props.project.canvas.height - element.height)),
    },
  })
}

function stopDrag(event: PointerEvent): void {
  if (!dragState) return
  dragState = null
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture(event.pointerId)) {
    target.releasePointerCapture(event.pointerId)
  }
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
  const horizontalSpace = viewportElement.value.clientWidth - 96
  const verticalSpace = viewportElement.value.clientHeight - 96
  const nextZoom = Math.min(
    horizontalSpace / props.project.canvas.width,
    verticalSpace / props.project.canvas.height,
    1,
  )
  zoom.value = Math.max(0.25, Math.round(nextZoom * 20) / 20)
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
    <div class="canvas-toolbar">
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
          class="artboard"
          :class="{ 'preview-board': preview }"
          :style="artboardStyle"
          @dragover.prevent
          @drop.prevent="dropComponent"
          @pointerdown="selectElement(null)"
        >
          <div
            v-for="(element, index) in project.elements"
            :key="element.id"
            class="canvas-element"
            :class="[`element-${element.type}`, { selected: selectedId === element.id && !preview }]"
            :style="elementStyle(element, index)"
            @pointerdown.stop="startDrag($event, element)"
            @pointermove="moveElement"
            @pointerup="stopDrag"
            @pointercancel="stopDrag"
            @click.stop="selectElement(element.id)"
          >
            <span v-if="selectedId === element.id && !preview" class="selection-label">
              {{ componentLabel(element.type) }}
            </span>

            <div v-if="element.type === 'text'" class="text-content">{{ element.text }}</div>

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

          <template v-if="anchorGuides.handles.length">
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

    <div class="canvas-statusbar">
      <span v-if="preview"><span class="preview-dot"></span> 正在预览 {{ VIEWPORTS[viewport].label }}页面</span>
      <span v-else>拖动组件调整位置 · 右侧编辑属性</span>
      <span v-if="!preview"><kbd>Delete</kbd> 删除 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存</span>
      <span v-else>输入框可在预览中直接输入</span>
    </div>
  </main>
</template>

<style scoped>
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
  position: absolute;
  left: 50%;
  color: var(--text-light);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 10px;
  transform: translateX(-50%);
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
  opacity: 0.85;
}

.image-content,
.image-placeholder {
  width: 100%;
  height: 100%;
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
  border: 1px dashed #cbd5e1;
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
  filter: brightness(1.05);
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
