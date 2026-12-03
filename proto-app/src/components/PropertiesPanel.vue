<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { layerName, isShape } from '../data/defaults'
import {
  layoutFieldValue,
  patchLayoutField,
  type LayoutOffsetField,
} from '../utils/anchors'
import type {
  CanvasPatch,
  CanvasSettings,
  ElementPatch,
  LayoutMode,
  NormalizedAnchors,
  ProtoElement,
  UpdateElementPayload,
} from '../types'

const props = withDefaults(defineProps<{
  element?: ProtoElement | null
  canvas: CanvasSettings
}>(), {
  element: null,
})

const emit = defineEmits<{
  'update-element': [payload: UpdateElementPayload]
  'update-canvas': [patch: CanvasPatch]
  duplicate: []
  delete: []
}>()

type NumericElementKey = 'x' | 'y' | 'width' | 'height' | 'fontSize' | 'borderRadius'
type HorizontalPreset = 'left' | 'center' | 'right' | 'stretch'
type VerticalPreset = 'top' | 'center' | 'bottom' | 'stretch'

type AnchorPreset = {
  key: string
  label: string
  horizontal: HorizontalPreset
  vertical: VerticalPreset
  anchors: NormalizedAnchors
}

const horizontalPresets = [
  { id: 'left', label: '左', point: 0 },
  { id: 'center', label: '居中', point: 0.5 },
  { id: 'right', label: '右', point: 1 },
  { id: 'stretch', label: '水平拉伸', point: null },
] as const
const verticalPresets = [
  { id: 'top', label: '顶部', point: 0 },
  { id: 'center', label: '居中', point: 0.5 },
  { id: 'bottom', label: '底部', point: 1 },
  { id: 'stretch', label: '垂直拉伸', point: null },
] as const

const anchorPresets: AnchorPreset[] = verticalPresets.flatMap((vertical) => (
  horizontalPresets.map((horizontal) => ({
    key: `${vertical.id}-${horizontal.id}`,
    label: `${horizontal.label} / ${vertical.label}`,
    horizontal: horizontal.id,
    vertical: vertical.id,
    anchors: {
      minX: horizontal.point ?? 0,
      maxX: horizontal.point ?? 1,
      minY: vertical.point ?? 0,
      maxY: vertical.point ?? 1,
    },
  }))
))

const horizontalStretches = computed(() => {
  const anchors = props.element?.layout.anchors
  return props.element?.layout.mode === 'anchors' && anchors && anchors.minX !== anchors.maxX
})
const verticalStretches = computed(() => {
  const anchors = props.element?.layout.anchors
  return props.element?.layout.mode === 'anchors' && anchors && anchors.minY !== anchors.maxY
})
const horizontalStartField = computed<LayoutOffsetField>(() => horizontalStretches.value ? 'left' : 'x')
const horizontalEndField = computed<LayoutOffsetField>(() => horizontalStretches.value ? 'right' : 'width')
const verticalStartField = computed<LayoutOffsetField>(() => verticalStretches.value ? 'top' : 'y')
const verticalEndField = computed<LayoutOffsetField>(() => verticalStretches.value ? 'bottom' : 'height')

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? ''
}

function update(key: keyof ElementPatch, value: string | number): void {
  if (!props.element) return
  emit('update-element', {
    id: props.element.id,
    patch: { [key]: value } as ElementPatch,
  })
}

function updateNumber(key: NumericElementKey, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) update(key, value)
}

function geometryValue(field: LayoutOffsetField): number {
  if (!props.element) return 0
  if (props.element.layout.mode === 'scale') return props.element[field as 'x' | 'y' | 'width' | 'height']
  return layoutFieldValue(props.element, props.canvas, field)
}

function updateGeometry(field: LayoutOffsetField, event: Event): void {
  if (!props.element) return
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return

  if (props.element.layout.mode === 'scale') {
    update(field as 'x' | 'y' | 'width' | 'height', value)
    return
  }
  emit('update-element', {
    id: props.element.id,
    patch: patchLayoutField(props.element, props.canvas, field, value),
  })
}

function setLayoutMode(mode: LayoutMode): void {
  if (!props.element) return
  emit('update-element', {
    id: props.element.id,
    patch: {
      layout: {
        mode,
        anchors: { ...props.element.layout.anchors },
      },
    },
  })
}

function isPresetActive(preset: AnchorPreset): boolean {
  if (!props.element || props.element.layout.mode !== 'anchors') return false
  const current = props.element.layout.anchors
  return current.minX === preset.anchors.minX
    && current.maxX === preset.anchors.maxX
    && current.minY === preset.anchors.minY
    && current.maxY === preset.anchors.maxY
}

function applyPreset(preset: AnchorPreset): void {
  if (!props.element) return
  emit('update-element', {
    id: props.element.id,
    patch: {
      layout: {
        mode: 'anchors',
        anchors: { ...preset.anchors },
      },
    },
  })
}

function presetMarkStyle(preset: AnchorPreset): Record<string, string> {
  const style: Record<string, string> = {}
  if (preset.horizontal === 'stretch') {
    style.left = '3px'
    style.right = '3px'
  } else {
    style.width = '4px'
    style.left = preset.horizontal === 'left' ? '3px' : preset.horizontal === 'center' ? 'calc(50% - 2px)' : 'calc(100% - 7px)'
  }
  if (preset.vertical === 'stretch') {
    style.top = '3px'
    style.bottom = '3px'
  } else {
    style.height = '4px'
    style.top = preset.vertical === 'top' ? '3px' : preset.vertical === 'center' ? 'calc(50% - 2px)' : 'calc(100% - 7px)'
  }
  return style
}

function updateCanvasNumber(key: 'width' | 'height', event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('update-canvas', { [key]: value })
}

function renameLayer(event:Event){
  if(!props.element)return
  const input=event.target as HTMLInputElement
  const name=input.value.trim() || layerName(props.element)
  input.value=name
  if(name!==layerName(props.element))update('name',name)
}
</script>

<template>
  <aside class="properties-panel">
    <template v-if="element">
      <div class="properties-header">
        <div>
          <span class="eyebrow">图层名称</span>
          <input class="layer-name-field" aria-label="所选图层名称" :value="layerName(element)" maxlength="120" @keydown.enter="!$event.isComposing && ($event.target as HTMLInputElement).blur()" @change="renameLayer" />
        </div>
        <span class="component-type">{{ element.type }}</span>
      </div>

      <div class="properties-scroll">
        <slot />
        <section v-if="!isShape(element.type)" class="property-section">
          <h3>内容</h3>
          <label class="field-label">
            <span>{{ isShape(element.type) ? '图层名称' : element.type === 'input' ? '占位提示' : element.type === 'image' ? '替代文本' : '文本' }}</span>
            <textarea
              :value="element.text"
              :rows="element.type === 'text' ? 3 : 2"
              @input="update('text', inputValue($event))"
            ></textarea>
          </label>
          <label v-if="element.type === 'image'" class="field-label image-url-field">
            <span>图片 URL <small>留空显示占位</small></span>
            <input
              type="url"
              :value="element.src"
              placeholder="https://example.com/image.png"
              @input="update('src', inputValue($event))"
            />
          </label>
        </section>

        <section class="property-section">
          <h3>位置与尺寸</h3>
          <div class="number-grid">
            <label class="number-field">
              <span>{{ horizontalStretches ? '左' : 'X' }}</span>
              <input type="number" :value="Math.round(geometryValue(horizontalStartField))" @input="updateGeometry(horizontalStartField, $event)" />
            </label>
            <label class="number-field">
              <span>{{ verticalStretches ? '顶' : 'Y' }}</span>
              <input type="number" :value="Math.round(geometryValue(verticalStartField))" @input="updateGeometry(verticalStartField, $event)" />
            </label>
            <label class="number-field">
              <span>{{ horizontalStretches ? '右' : '宽' }}</span>
              <input type="number" :min="horizontalStretches ? undefined : 20" :value="Math.round(geometryValue(horizontalEndField))" @input="updateGeometry(horizontalEndField, $event)" />
            </label>
            <label class="number-field">
              <span>{{ verticalStretches ? '底' : '高' }}</span>
              <input type="number" :min="verticalStretches ? undefined : element.type === 'line' ? 1 : 20" :value="Math.round(geometryValue(verticalEndField))" @input="updateGeometry(verticalEndField, $event)" />
            </label>
          </div>
        </section>

        <section class="property-section">
          <div class="layout-heading">
            <h3>布局</h3>
            <div class="layout-mode-control">
              <button type="button" :class="{ active: element.layout.mode === 'anchors' }" data-layout-mode="anchors" @click="setLayoutMode('anchors')">锚点</button>
              <button type="button" :class="{ active: element.layout.mode === 'scale' }" data-layout-mode="scale" @click="setLayoutMode('scale')">Scale</button>
            </div>
          </div>
          <div v-if="element.layout.mode === 'anchors'" class="anchor-preset-grid">
            <button
              v-for="preset in anchorPresets"
              :key="preset.key"
              class="anchor-preset"
              :class="{ active: isPresetActive(preset) }"
              type="button"
              :title="preset.label"
              :aria-label="preset.label"
              :data-anchor-preset="preset.key"
              @click="applyPreset(preset)"
            >
              <span class="preset-frame">
                <span class="preset-mark" :style="presetMarkStyle(preset)"></span>
              </span>
            </button>
          </div>
        </section>

        <section class="property-section">
          <h3>外观</h3>
          <div v-if="!isShape(element.type) || element.type === 'rectangle'" class="number-grid style-numbers">
            <label v-if="!isShape(element.type)" class="number-field">
              <span>字号</span>
              <input type="number" min="8" max="96" :value="element.fontSize" @input="updateNumber('fontSize', $event)" />
            </label>
            <label class="number-field">
              <span>圆角</span>
              <input type="number" min="0" max="100" :value="element.borderRadius" @input="updateNumber('borderRadius', $event)" />
            </label>
          </div>

          <div v-if="!isShape(element.type)" class="color-row">
            <span>文字颜色</span>
            <label class="color-field">
              <input type="color" :value="element.color" @input="update('color', inputValue($event))" />
              <code>{{ element.color }}</code>
            </label>
          </div>
          <div v-if="element.type !== 'text'" class="color-row">
            <span>{{ isShape(element.type) ? '填充颜色' : '背景颜色' }}</span>
            <label class="color-field">
              <input type="color" :value="element.background" @input="update('background', inputValue($event))" />
              <code>{{ element.background }}</code>
            </label>
          </div>
          <div v-if="element.type === 'input'" class="color-row">
            <span>边框颜色</span>
            <label class="color-field">
              <input type="color" :value="element.borderColor" @input="update('borderColor', inputValue($event))" />
              <code>{{ element.borderColor }}</code>
            </label>
          </div>

          <div v-if="element.type !== 'image' && !isShape(element.type)" class="alignment-row">
            <span>对齐方式</span>
            <div class="alignment-control">
              <button
                v-for="alignment in ['left', 'center', 'right']"
                :key="alignment"
                type="button"
                :class="{ active: element.textAlign === alignment }"
                :title="{ left: '左对齐', center: '居中', right: '右对齐' }[alignment]"
                @click="update('textAlign', alignment)"
              >
                <AppIcon :name="alignment === 'left' ? 'alignLeft' : alignment === 'center' ? 'alignCenter' : 'alignRight'" :size="16" />
              </button>
            </div>
          </div>
        </section>
      </div>

      <div class="property-actions">
        <button type="button" title="快速复制 (Ctrl/Cmd+D)" @click="emit('duplicate')"><AppIcon name="duplicate" :size="15" /> 复制</button>
        <button class="delete-action" type="button" @click="emit('delete')"><AppIcon name="trash" :size="15" /> 删除</button>
      </div>
    </template>

    <template v-else>
      <div class="properties-header">
        <div>
          <span class="eyebrow">当前页面</span>
          <h2>画布设置</h2>
        </div>
        <AppIcon name="monitor" :size="20" />
      </div>
      <div class="properties-scroll">
        <slot />
        <section class="property-section">
          <h3>页面尺寸</h3>
          <div class="number-grid">
            <label class="number-field">
              <span>宽</span>
              <input type="number" min="320" max="1920" :value="canvas.width" @input="updateCanvasNumber('width', $event)" />
            </label>
            <label class="number-field">
              <span>高</span>
              <input type="number" min="400" max="1600" :value="canvas.height" @input="updateCanvasNumber('height', $event)" />
            </label>
          </div>
          <div class="color-row canvas-color-row">
            <span>画布背景</span>
            <label class="color-field">
              <input type="color" :value="canvas.background" @input="emit('update-canvas', { background: inputValue($event) })" />
              <code>{{ canvas.background }}</code>
            </label>
          </div>
        </section>
        <div class="selection-hint">
          <span class="hint-icon"><AppIcon name="cursor" :size="20" /></span>
          <h3>选择一个组件</h3>
          <p>点击画布中的组件，即可在这里编辑内容、位置、尺寸和样式。</p>
        </div>
      </div>
    </template>
  </aside>
</template>

<style scoped>
.properties-header > div{min-width:0}.layer-name-field{width:100%;min-width:0;border:1px solid transparent;padding:3px 0;border-radius:4px;font-family:inherit;font-weight:600;font-size:13px;color:var(--text);background:transparent;text-overflow:ellipsis}.layer-name-field:hover,.layer-name-field:focus{border-color:var(--line)}

.properties-panel {
  --panel-inset: 18px;
  --panel-gap: 8px;
  --panel-columns: repeat(2, minmax(0, 1fr));
  display: flex;
  min-height: 0;
  flex-direction: column;
  background: #fff;
  border-left: 1px solid var(--line);
}

.properties-header {
  display: flex;
  height: 65px;
  flex: none;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--panel-inset);
  color: var(--text-light);
  border-bottom: 1px solid var(--line-soft);
}

.eyebrow {
  display: block;
  margin-bottom: 4px;
  color: var(--text-light);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.properties-header h2 {
  margin: 0;
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.component-type {
  padding: 3px 7px;
  color: var(--primary);
  background: #ededff;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 9px;
  text-transform: uppercase;
}

.properties-header,
.property-actions {
  overflow: hidden;
  scrollbar-gutter: stable;
}

.properties-scroll {
  min-height: 0;
  flex: 1;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.property-section {
  padding: 18px var(--panel-inset);
  border-bottom: 1px solid var(--line-soft);
}

.property-section h3 {
  margin: 0 0 13px;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.field-label {
  display: flex;
  flex-direction: column;
  gap: 7px;
  color: var(--text-light);
  font-size: 10px;
}

.field-label > span {
  display: flex;
  justify-content: space-between;
}

.field-label small {
  color: #a5acb8;
  font-size: 9px;
}

textarea,
.field-label > input {
  width: 100%;
  padding: 9px 10px;
  resize: vertical;
  color: var(--text);
  background: #fff;
  border: 1px solid #dfe4eb;
  border-radius: 6px;
  outline: none;
  font-family: inherit;
  font-size: 11px;
  line-height: 1.5;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.field-label > input {
  height: 34px;
  resize: none;
}

textarea:focus,
.field-label > input:focus,
.number-field:focus-within {
  border-color: #818cf8;
  box-shadow: 0 0 0 3px #eef2ff;
}

.image-url-field {
  margin-top: 13px;
}

.number-grid {
  display: grid;
  grid-template-columns: var(--panel-columns);
  gap: var(--panel-gap);
}

.number-field {
  display: flex;
  height: 34px;
  align-items: center;
  padding: 0 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}

.number-field span {
  min-width: 23px;
  color: var(--text-light);
  font-size: 9px;
}

.number-field input {
  width: 100%;
  min-width: 0;
  padding: 0;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  outline: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.style-numbers > :only-child {
  grid-column: 1 / -1;
}

.style-numbers {
  margin-bottom: 16px;
}

.color-row,
.alignment-row {
  display: grid;
  grid-template-columns: var(--panel-columns);
  gap: var(--panel-gap);
  min-height: 34px;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  color: var(--text-light);
  font-size: 10px;
}

.color-field {
  display: flex;
  height: 31px;
  align-items: center;
  gap: 7px;
  padding: 4px 8px 4px 4px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}

.color-field input {
  width: 23px;
  height: 21px;
  padding: 0;
  overflow: hidden;
  background: transparent;
  border: 0;
  border-radius: 4px;
  cursor: pointer;
}

.color-field input::-webkit-color-swatch-wrapper {
  padding: 0;
}

.color-field input::-webkit-color-swatch {
  border: 0;
  border-radius: 3px;
}

.color-field code {
  min-width: 0;
  color: var(--text-secondary);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 9px;
  text-transform: uppercase;
}

.layout-heading {
  display: grid;
  grid-template-columns: var(--panel-columns);
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
}

.layout-heading h3 {
  margin: 0;
}

.layout-mode-control {
  display: flex;
  padding: 2px;
  background: #f5f5f7;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.layout-mode-control button {
  min-width: 0;
  flex: 1;
  height: 25px;
  padding: 0 3px;
  color: #86868b;
  background: transparent;
  border: 0;
  border-radius: 6px;
  font-size: 10px;
}

.layout-mode-control button.active {
  color: var(--primary);
  background: #fff;
  box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
}

.anchor-preset-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--panel-gap);
  margin-top: 15px;
}

.anchor-preset {
  display: grid;
  width: 100%;
  height: 34px;
  place-items: center;
  padding: 0;
  background: #f5f5f7;
  border: 1px solid transparent;
  border-radius: 8px;
  transition: background 0.15s, border-color 0.15s;
}

.anchor-preset:hover {
  background: #ececf1;
}

.anchor-preset.active {
  background: #0a84ff;
  border-color: #0a84ff;
  box-shadow: 0 2px 6px rgb(10 132 255 / 22%);
}

.preset-frame {
  position: relative;
  display: block;
  width: 23px;
  height: 23px;
  border: 1.5px solid #c7c7cc;
  border-radius: 5px;
}

.preset-mark {
  position: absolute;
  background: #86868b;
  border-radius: 2px;
}

.anchor-preset.active .preset-frame {
  border-color: rgb(255 255 255 / 85%);
}

.anchor-preset.active .preset-mark {
  background: #fff;
}

.alignment-control {
  display: flex;
  padding: 2px;
  background: #f1f5f9;
  border-radius: 6px;
}

.alignment-control button {
  display: grid;
  flex: 1;
  min-width: 0;
  height: 26px;
  place-items: center;
  color: var(--text-light);
  background: transparent;
  border: 0;
  border-radius: 4px;
}

.alignment-control button.active {
  color: var(--primary);
  background: #fff;
  box-shadow: 0 1px 3px rgb(15 23 42 / 12%);
}

.property-actions {
  display: grid;
  flex: none;
  grid-template-columns: var(--panel-columns);
  gap: var(--panel-gap);
  padding: 13px var(--panel-inset);
  background: #fff;
  border-top: 1px solid var(--line);
}

.property-actions button {
  display: flex;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--text-secondary);
  background: #fff;
  border: 1px solid #dfe4eb;
  border-radius: 6px;
  font-size: 10px;
}

.property-actions button:hover {
  background: #f8fafc;
}

.property-actions .delete-action {
  color: #dc4b4b;
  border-color: #f3d5d5;
}

.property-actions .delete-action:hover {
  background: #fff5f5;
}

.canvas-color-row {
  margin-top: 16px;
}

.selection-hint {
  margin: 24px 19px;
  padding: 22px 16px;
  color: var(--text-light);
  background: #f8fafc;
  border: 1px dashed #dce2ea;
  border-radius: 9px;
  text-align: center;
}

.hint-icon {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  margin: 0 auto 11px;
  color: var(--primary);
  background: #ededff;
  border-radius: 50%;
}

.selection-hint h3 {
  margin: 0 0 7px;
  color: var(--text-secondary);
  font-size: 11px;
}

.selection-hint p {
  margin: 0;
  font-size: 10px;
  line-height: 1.7;
}
</style>
