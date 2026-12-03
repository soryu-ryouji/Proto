<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { COMPONENT_TYPES } from '../data/defaults'
import type { ComponentType, ProtoElement } from '../types'

const props = withDefaults(defineProps<{
  elements: ProtoElement[]
  selectedId?: string | null
}>(), {
  selectedId: null,
})

const emit = defineEmits<{
  add: [type: ComponentType]
  select: [id: string]
}>()
const orderedElements = computed(() => [...props.elements].reverse())

function componentLabel(type: ComponentType): string {
  return COMPONENT_TYPES.find((item) => item.type === type)?.label || type
}

function elementName(element: ProtoElement): string {
  const text = element.text?.split('\n')[0]
  return text || componentLabel(element.type)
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
    <section class="library-section">
      <div class="section-heading">
        <h2>基础组件</h2>
        <span>点击或拖入画布</span>
      </div>
      <div class="component-grid">
        <button
          v-for="component in COMPONENT_TYPES"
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
            <small>{{ component.description }}</small>
          </span>
          <AppIcon class="add-icon" name="plus" :size="15" />
        </button>
      </div>
    </section>

    <section class="layers-section">
      <div class="section-heading layers-heading">
        <h2><AppIcon name="layers" :size="16" /> 图层</h2>
        <span class="count-badge">{{ elements.length }}</span>
      </div>
      <div v-if="orderedElements.length" class="layer-list">
        <button
          v-for="element in orderedElements"
          :key="element.id"
          class="layer-item"
          :class="{ active: selectedId === element.id }"
          type="button"
          @click="emit('select', element.id)"
        >
          <AppIcon :name="elementIcon(element)" :size="15" />
          <span>{{ elementName(element) }}</span>
        </button>
      </div>
      <div v-else class="empty-layers">
        <AppIcon name="layers" :size="24" />
        <p>画布还没有组件</p>
      </div>
    </section>

    <div class="library-tip">
      <AppIcon name="cursor" :size="16" />
      <span>选中组件后拖动，方向键可微调位置</span>
    </div>
  </aside>
</template>

<style scoped>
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
