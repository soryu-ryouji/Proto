<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import { COMPONENT_TYPES } from '../data/defaults'
import type {
  AnchorConstraints,
  CanvasPatch,
  CanvasSettings,
  ComponentType,
  ElementPatch,
  HorizontalConstraint,
  ProtoElement,
  UpdateElementPayload,
  VerticalConstraint,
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

type ConstraintOption<T> = {
  value: T
  label: string
  icon: string
}

const horizontalOptions: ConstraintOption<HorizontalConstraint>[] = [
  { value: 'left', label: '左锚定', icon: 'anchorLeft' },
  { value: 'center', label: '水平居中', icon: 'anchorCenterX' },
  { value: 'right', label: '右锚定', icon: 'anchorRight' },
  { value: 'stretch', label: '左右拉伸', icon: 'stretchX' },
  { value: 'scale', label: '水平等比缩放', icon: 'scale' },
]

const verticalOptions: ConstraintOption<VerticalConstraint>[] = [
  { value: 'top', label: '顶部锚定', icon: 'anchorTop' },
  { value: 'center', label: '垂直居中', icon: 'anchorCenterY' },
  { value: 'bottom', label: '底部锚定', icon: 'anchorBottom' },
  { value: 'stretch', label: '上下拉伸', icon: 'stretchY' },
  { value: 'scale', label: '垂直等比缩放', icon: 'scale' },
]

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

function updateConstraint<Axis extends keyof AnchorConstraints>(
  axis: Axis,
  value: AnchorConstraints[Axis],
): void {
  if (!props.element) return
  emit('update-element', {
    id: props.element.id,
    patch: {
      constraints: {
        ...props.element.constraints,
        [axis]: value,
      },
    },
  })
}

function updateCanvasNumber(key: 'width' | 'height', event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('update-canvas', { [key]: value })
}

function labelFor(type: ComponentType): string {
  return COMPONENT_TYPES.find((item) => item.type === type)?.label || '组件'
}
</script>

<template>
  <aside class="properties-panel">
    <template v-if="element">
      <div class="properties-header">
        <div>
          <span class="eyebrow">已选中</span>
          <h2>{{ labelFor(element.type) }}组件</h2>
        </div>
        <span class="component-type">{{ element.type }}</span>
      </div>

      <div class="properties-scroll">
        <section class="property-section">
          <h3>内容</h3>
          <label class="field-label">
            <span>{{ element.type === 'input' ? '占位提示' : element.type === 'image' ? '替代文本' : '文本' }}</span>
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
              <span>X</span>
              <input type="number" min="0" :value="Math.round(element.x)" @input="updateNumber('x', $event)" />
            </label>
            <label class="number-field">
              <span>Y</span>
              <input type="number" min="0" :value="Math.round(element.y)" @input="updateNumber('y', $event)" />
            </label>
            <label class="number-field">
              <span>宽</span>
              <input type="number" min="20" :value="Math.round(element.width)" @input="updateNumber('width', $event)" />
            </label>
            <label class="number-field">
              <span>高</span>
              <input type="number" min="20" :value="Math.round(element.height)" @input="updateNumber('height', $event)" />
            </label>
          </div>
        </section>

        <section class="property-section">
          <h3>锚点约束</h3>
          <div class="constraint-row">
            <span>水平</span>
            <div class="constraint-control">
              <button
                v-for="option in horizontalOptions"
                :key="option.value"
                type="button"
                :class="{ active: element.constraints.horizontal === option.value }"
                :title="option.label"
                :aria-label="option.label"
                :data-constraint="`horizontal-${option.value}`"
                @click="updateConstraint('horizontal', option.value)"
              >
                <AppIcon :name="option.icon" :size="16" />
              </button>
            </div>
          </div>
          <div class="constraint-row">
            <span>垂直</span>
            <div class="constraint-control">
              <button
                v-for="option in verticalOptions"
                :key="option.value"
                type="button"
                :class="{ active: element.constraints.vertical === option.value }"
                :title="option.label"
                :aria-label="option.label"
                :data-constraint="`vertical-${option.value}`"
                @click="updateConstraint('vertical', option.value)"
              >
                <AppIcon :name="option.icon" :size="16" />
              </button>
            </div>
          </div>
        </section>

        <section class="property-section">
          <h3>外观</h3>
          <div class="number-grid style-numbers">
            <label class="number-field">
              <span>字号</span>
              <input type="number" min="8" max="96" :value="element.fontSize" @input="updateNumber('fontSize', $event)" />
            </label>
            <label class="number-field">
              <span>圆角</span>
              <input type="number" min="0" max="100" :value="element.borderRadius" @input="updateNumber('borderRadius', $event)" />
            </label>
          </div>

          <div class="color-row">
            <span>文字颜色</span>
            <label class="color-field">
              <input type="color" :value="element.color" @input="update('color', inputValue($event))" />
              <code>{{ element.color }}</code>
            </label>
          </div>
          <div v-if="element.type !== 'text'" class="color-row">
            <span>背景颜色</span>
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

          <div v-if="element.type !== 'image'" class="alignment-row">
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
        <button type="button" @click="emit('duplicate')"><AppIcon name="duplicate" :size="15" /> 复制</button>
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
.properties-panel {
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
  padding: 0 19px;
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

.properties-scroll {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}

.property-section {
  padding: 19px;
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
  grid-template-columns: 1fr 1fr;
  gap: 9px;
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

.style-numbers {
  margin-bottom: 16px;
}

.color-row,
.alignment-row {
  display: flex;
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
  min-width: 53px;
  color: var(--text-secondary);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 9px;
  text-transform: uppercase;
}

.constraint-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
}

.constraint-row > span {
  flex: none;
  color: var(--text-secondary);
  font-size: 11px;
}

.constraint-control {
  display: grid;
  grid-template-columns: repeat(5, 28px);
  gap: 1px;
  padding: 3px;
  background: #f5f5f7;
  border: 1px solid #e5e7eb;
  border-radius: 9px;
}

.constraint-control button {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  padding: 0;
  color: #86868b;
  background: transparent;
  border: 0;
  border-radius: 6px;
  transition: color 0.15s, background 0.15s, box-shadow 0.15s;
}

.constraint-control button:hover {
  color: var(--primary);
  background: rgb(255 255 255 / 65%);
}

.constraint-control button.active {
  color: var(--primary);
  background: #fff;
  box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
}

.alignment-control {
  display: flex;
  padding: 2px;
  background: #f1f5f9;
  border-radius: 6px;
}

.alignment-control button {
  display: grid;
  width: 30px;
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
  grid-template-columns: 1fr 1fr;
  gap: 9px;
  padding: 13px 18px;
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
