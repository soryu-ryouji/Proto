<script setup lang="ts">
import { computed, ref } from 'vue'
import RenameInput from './RenameInput.vue'
import AppIcon from './AppIcon.vue'
import { layerRows, type Placement } from '../utils/layers'
import { COMPONENT_TYPES, isShape, layerName } from '../data/defaults'
import type { ComponentType, ProtoElement } from '../types'

const props = withDefaults(defineProps<{
  libraryHover: boolean
  elements: ProtoElement[]
  multi: string[]
  selectedId?: string | null
}>(), {
  selectedId: null,
})

const emit = defineEmits<{
  rename: [id:string,name:string]
  place: [ids: string[], target: ProtoElement, placement: Placement]
  add: [type: ComponentType]
  select: [id: string, additive: boolean]
}>()
const orderedElements = computed(() => layerRows(props.elements))
const indicator = ref<{ id: string; placement: Placement } | null>(null)
let dragged: string[] = []
function startLayer(event: DragEvent, id: string) {
  if (!event.dataTransfer) return
  dragged = props.multi.includes(id) ? props.multi : [id]
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('application/x-proto-layer', id)
}
function overLayer(event: DragEvent, id: string) {
  if (!dragged.length) return
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const ratio = (event.clientY - rect.top) / rect.height
  const placement = ratio < .25 ? 'above' : ratio > .75 ? 'below' : 'inside'
  indicator.value = { id, placement }
}
function endLayer() {
  dragged = []
  indicator.value = null
}
function dropLayer(el: ProtoElement) {
  if (indicator.value?.id === el.id) emit('place', dragged, el, indicator.value.placement)
  endLayer()
}

const renaming=ref<string|null>(null)
defineExpose({rename(id:string){renaming.value=id}})
function endRename(el:ProtoElement,name:string){
  renaming.value=null
  if(name!==layerName(el))emit('rename',el.id,name)
}
function elementIcon(element: ProtoElement): string {
  return COMPONENT_TYPES.find((item) => item.type === element.type)?.icon || 'layers'
}

function startDrag(event: DragEvent, type: ComponentType): void {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'copy'
  event.dataTransfer.setData('application/x-proto-component', type)
  event.dataTransfer.setData('text/plain', type)
}
</script>

<template>
  <aside class="library-panel">
    <slot name="pages" />
    <section class="library-section" data-component-drop :class="{receiving: libraryHover}" v-if="$slots.library">
      <slot name="library" />
      <template v-for="group in [false, true]" :key="String(group)">
      <div class="section-heading">
        <h2>{{ group ? '基础图形' : '基础组件' }}</h2>

      </div>
      <div class="component-grid">
        <button
          v-for="component in COMPONENT_TYPES.filter(item => isShape(item.type) === group)"
          :key="component.type"
          class="component-card"
          type="button"
          draggable="true"
          @dragstart="startDrag($event, component.type)"
          @click="emit('add', component.type)"
        >
          <span class="component-icon"><AppIcon :name="component.icon" :size="21" /></span>
          <span class="component-copy">
            <strong>{{ component.label }}</strong>

          </span>
        </button>
      </div>
      </template>
    </section>

    <section class="layers-section">
      <div class="section-heading layers-heading">
        <h2><AppIcon name="layers" :size="16" /> 图层</h2>
        <span class="count-badge">{{ elements.length }}</span>
      </div>
      <div v-if="orderedElements.length" class="layer-list">
        <template v-for="{el: element, depth} in orderedElements" :key="element.id">
        <RenameInput v-if="renaming===element.id" :value="layerName(element)" label="图层名称" @finish="endRename(element,$event)" />
        <button v-else @dblclick="renaming=element.id" @keydown.f2.stop.prevent="renaming=element.id"
          class="layer-item" draggable="true"
          :style="{paddingLeft: (10 + depth * 14) + 'px'}"
          :data-placement="indicator?.id === element.id ? indicator.placement : undefined"
          @dragstart="startLayer($event, element.id)" @dragover="overLayer($event, element.id)"
          @drop.stop.prevent="dropLayer(element)" @dragend="endLayer"
          :class="{ active: selectedId === element.id || multi.includes(element.id) }"
          type="button"
          @click="emit('select', element.id, $event.shiftKey || $event.ctrlKey || $event.metaKey)"
        >
          <AppIcon :name="elementIcon(element)" :size="15" />
          <span>{{ layerName(element) }}</span>
        </button>
        </template>
      </div>
      <div v-else class="empty-layers">
        <AppIcon name="layers" :size="24" />
        <p>画布还没有组件</p>
      </div>
    </section>

    <slot name="layers" />
  </aside>
</template>

<style scoped>
.library-panel {overflow:auto}
.library-panel .library-section {padding:12px}
.library-section.receiving {background:#edf5ff; outline:2px solid #007aff; outline-offset:-3px}
.library-panel .component-card {flex-direction:row; align-items:center; padding:7px; gap:5px}
.library-panel .component-grid + .section-heading {margin-top:14px}
.layer-item[data-placement="above"] {box-shadow:inset 0 2px #007aff}
.layer-item[data-placement="below"] {box-shadow:inset 0 -2px #007aff}
.layer-item[data-placement="inside"] {outline:2px solid #007aff;outline-offset:-2px}

.library-panel {
  display: flex;
  min-height: 0;
  flex-direction: column;
  background: #fff;
  border-right: 1px solid var(--line);
}

.library-section {
  padding: 22px 18px 20px;
  border-bottom: 1px solid var(--line-soft);
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 15px;
}

.section-heading h2 {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.section-heading > span {
  color: var(--text-light);
  font-size: 10px;
}

.component-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
}

.component-card {
  position: relative;
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 13px 11px 11px;
  color: var(--text-secondary);
  background: #f8fafc;
  border: 1px solid #e9edf3;
  border-radius: 9px;
  cursor: grab;
  transition: border-color 0.16s, background 0.16s, transform 0.16s;
}

.component-card:hover {
  color: var(--primary);
  background: #f5f5ff;
  border-color: #c7d2fe;
  transform: translateY(-1px);
}

.component-card:active {
  cursor: grabbing;
  transform: translateY(0);
}

.component-icon {
  display: grid;
  width: 32px;
  height: 30px;
  place-items: center;
  color: var(--primary);
  background: #ededff;
  border-radius: 7px;
}

.component-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}

.component-copy strong {
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
}

.component-copy small {
  color: var(--text-light);
  font-size: 10px;
  white-space: nowrap;
}

.add-icon {
  position: absolute;
  top: 13px;
  right: 9px;
  opacity: 0;
  transition: opacity 0.15s;
}

.component-card:hover .add-icon {
  opacity: 1;
}

.layers-section {
  min-height: 140px;
  padding: 19px 12px 12px;
  overflow: hidden;
}

.layers-heading {
  padding: 0 6px;
  margin-bottom: 10px;
}

.section-heading .count-badge {
  min-width: 20px;
  padding: 2px 6px;
  color: var(--text-light);
  background: #f1f5f9;
  border-radius: 10px;
  text-align: center;
}

.layer-list {
  display: flex;
  max-height: 260px;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}

.layer-item {
  display: flex;
  width: 100%;
  min-width: 0;
  align-items: center;
  gap: 9px;
  padding: 8px 9px;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  border-radius: 6px;
  font-size: 11px;
  text-align: left;
}

.layer-item span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.layer-item:hover {
  background: #f5f7fa;
}

.layer-item.active {
  color: var(--primary);
  background: #ededff;
}

.empty-layers {
  display: grid;
  place-items: center;
  padding: 24px 0;
  color: #b0b8c5;
  font-size: 11px;
}

.empty-layers p {
  margin: 7px 0 0;
}

.library-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 18px;
  margin-top: auto;
  color: var(--text-light);
  background: #fafbfc;
  border-top: 1px solid var(--line-soft);
  font-size: 10px;
  line-height: 1.6;
}

.library-tip .app-icon {
  flex: none;
  margin-top: 1px;
}
</style>
