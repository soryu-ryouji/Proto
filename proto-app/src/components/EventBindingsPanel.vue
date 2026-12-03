<script setup lang="ts">
import { computed, ref } from 'vue'
import type {
  Action,
  Binding,
  EventType,
  InteractionSource,
  Page,
  PlayAction,
  Timeline,
  ProtoElement,
} from '../types'
import { createId } from '../data/defaults'
import { binding, playAction, triggerNames } from '../utils/events'
import { timeline, track } from '../utils/motion'
import { hoverPreset, staggerEntrance } from '../utils/presets'
const props = defineProps<{
  source: InteractionSource
  page: Page
  pages: Page[]
  library: Timeline[]
  selection: ProtoElement[]
}>()
const emit = defineEmits<{
  change: []
  edit: [source: string, binding: string, action: string]
}>()
const isPage = computed(() => props.source.id === props.page.id)
function presetKeys(role: string) {
  const action = props.source.bindings
    ?.flatMap((b) => b.actions)
    .find((a) => a.kind === 'play' && a.preset === role)
  if (action?.kind === 'play')
    return props.library
      .find((t) => t.id === action.timeline)
      ?.tracks.find((t) => t.property === 'scale')?.keys
}
const scale = ref(presetKeys('hover-in')?.at(-1)?.value ?? 1.08)
const enter = ref(presetKeys('hover-in')?.at(-1)?.time ?? 160)
const leave = ref(presetKeys('hover-out')?.at(-1)?.time ?? 120)
const gap = ref(80)
const chosenPreset = ref('hover')
const stateNames = computed(() => [
  ...new Set(
    [
      '默认',
      '悬停',
      '按下',
      '禁用',
      props.source.initialState,
      ...(props.source.bindings || []).flatMap((b) => [b.from, b.to]),
    ].filter((s): s is string => !!s),
  ),
])
const expanded = ref('')
function edit(source: InteractionSource, b: Binding, a: PlayAction) {
  expanded.value = b.id
  emit('edit', source.id, b.id, a.id)
}
function preset() {
  const items = props.selection.length ? props.selection : props.page.elements
  if ((isPage.value || chosenPreset.value === 'entrance') && !items.length)
    return
  const result =
    isPage.value || chosenPreset.value === 'entrance'
      ? staggerEntrance(
          props.page,
          items,
          props.library,
          Math.max(0, gap.value || 0),
        )
      : hoverPreset(
          props.source,
          props.library,
          Math.max(0.01, scale.value || 1),
          Math.max(1, enter.value || 1),
          Math.max(1, leave.value || 1),
          chosenPreset.value === 'button',
        )
  emit('change')
  edit(result.source, result.b, result.a)
}
function addBinding() {
  const unbound = triggers().find(
    (trigger) =>
      !props.source.bindings?.some((b) => b.trigger === trigger && !b.from),
  )
  const b = binding(unbound || (isPage.value ? 'pageenter' : 'click'))
  expanded.value = b.id
  ;(props.source.bindings ??= []).push(b)
  emit('change')
}
function newAnimation(b: Binding) {
  const self = isPage.value ? props.page.elements[0] : props.source
  const slot = isPage.value ? '图层 1' : 'self'
  const t = timeline('动画 ' + (props.library.length + 1), [
    track(slot, 'opacity', 0, 1),
  ])
  props.library.push(t)
  const a = playAction(t, self ? { [slot]: self.id } : {})
  b.actions.push(a)
  emit('change')
  edit(props.source, b, a)
}
function addAction(b: Binding, event: Event) {
  const input = event.target as HTMLSelectElement
  const value = input.value
  input.value = ''
  if (value === 'new') {
    newAnimation(b)
    return
  }
  let a: Action
  if (value === 'back') a = { id: createId(), kind: 'back' }
  else if (value === 'navigate')
    a = {
      id: createId(),
      kind: 'navigate',
      page:
        props.pages.find((p) => p.id !== props.page.id)?.id || props.page.id,
    }
  else {
    const t = props.library.find((t) => t.id === value)
    if (!t) return
    a = playAction(t)
  }
  b.actions.push(a)
  emit('change')
}
function move(b: Binding, index: number) {
  if (!index) return
  const [a] = b.actions.splice(index, 1)
  b.actions.splice(index - 1, 0, a)
  emit('change')
}
function text(event: Event) {
  return (event.target as HTMLInputElement).value
}
function triggers() {
  return Object.keys(triggerNames).filter((k) =>
    isPage.value ? k === 'pageenter' : k !== 'pageenter',
  ) as EventType[]
}
</script>
<template>
  <section class="bindings">
    <header>
      <strong>交互</strong><button @click="addBinding">＋ 绑定</button>
    </header>
    <div class="preset">
      <select v-if="!isPage" v-model="chosenPreset" aria-label="交互预设">
        <option value="hover">悬停反馈</option>
        <option value="entrance">依次入场</option>
        <option value="button">按钮状态机</option>
      </select>
      <strong v-else>页面入场</strong>
      <template v-if="!isPage && chosenPreset !== 'entrance'">
        <label
          >放大倍率<input
            v-model.number="scale"
            type="number"
            min=".01"
            step=".01"
        /></label>
        <label
          >进入 ms<input v-model.number="enter" type="number" min="1"
        /></label>
        <label
          >退出 ms<input v-model.number="leave" type="number" min="1"
        /></label>
      </template>
      <label v-else
        >间隔 ms<input v-model.number="gap" type="number" min="0"
      /></label>
      <button @click="preset">应用预设</button>
    </div>
    <details v-if="!isPage">
      <summary>状态机</summary>
      <label
        >初始状态<input
          list="motion-states"
          :value="source.initialState || '默认'"
          @change="
            ($event) => {
              source.initialState = text($event) || '默认'
              emit('change')
            }
          "
      /></label>
      <label
        >禁用状态<input
          list="motion-states"
          :value="source.disabledState"
          placeholder="无"
          @change="
            ($event) => {
              source.disabledState = text($event)
              emit('change')
            }
          "
      /></label>
    </details>
    <datalist id="motion-states">
      <option v-for="name in stateNames" :key="name" :value="name" />
    </datalist>
    <details
      class="binding-card"
      v-for="(b, bi) in source.bindings"
      :key="b.id"
      :open="expanded === b.id"
    >
      <summary @click.prevent="expanded = expanded === b.id ? '' : b.id">
        {{ triggerNames[b.trigger] }}
        <span>{{ b.from || '' }}{{ b.to ? ' → ' + b.to : '' }}</span>
      </summary>
      <header>
        <select
          aria-label="监听事件"
          v-model="b.trigger"
          @change="emit('change')"
        >
          <option v-for="k in triggers()" :key="k" :value="k">
            {{ triggerNames[k] }}
          </option>
        </select>
        <button
          aria-label="删除绑定"
          @click="
            () => {
              source.bindings!.splice(bi, 1)
              emit('change')
            }
          "
        >
          −
        </button>
      </header>
      <details v-if="!isPage" :open="!!(b.from || b.to)">
        <summary>状态过渡</summary>
        <label
          >当前状态<input
            list="motion-states"
            placeholder="任意"
            v-model="b.from"
            @change="emit('change')"
        /></label>
        <label
          >目标状态<input
            list="motion-states"
            placeholder="保持"
            v-model="b.to"
            @change="emit('change')"
        /></label>
      </details>
      <span
        v-if="
          source.bindings
            ?.slice(0, bi)
            .some(
              (other) =>
                other.trigger === b.trigger &&
                (other.from || '') === (b.from || '') &&
                (other.to || other.actions.length),
            )
        "
        role="status"
        >同条件的绑定按列表顺序优先匹配</span
      >
      <div v-for="(a, i) in b.actions" :key="a.id" class="action">
        <header>
          <span
            >{{ i + 1 }} ·
            {{
              a.kind === 'play'
                ? '播放动画'
                : a.kind === 'back'
                  ? '返回上一页'
                  : '跳转页面'
            }}</span
          >
          <div>
            <button v-if="i" title="上移" @click="move(b, i)">↑</button
            ><button
              title="移除动作"
              @click="
                () => {
                  b.actions.splice(i, 1)
                  emit('change')
                }
              "
            >
              −
            </button>
          </div>
        </header>
        <select
          v-if="a.kind === 'navigate'"
          v-model="a.page"
          aria-label="目标页面"
          @change="emit('change')"
        >
          <option v-for="p in pages" :key="p.id" :value="p.id">
            {{ p.name }}
          </option>
        </select>
        <template v-if="a.kind === 'play'">
          <button @click="edit(source, b, a)">
            {{ library.find((t) => t.id === a.timeline)?.name || '缺失动画' }} ·
            编辑
          </button>
          <label
            >播放倍率<input
              type="number"
              min=".05"
              max="20"
              step=".05"
              :value="a.speed"
              @change="
                ($event) => {
                  a.speed = Math.max(
                    0.05,
                    Math.min(20, Number(text($event)) || 1),
                  )
                  emit('change')
                }
              "
          /></label>
          <label
            >优先级<input
              type="number"
              step="1"
              v-model.number="a.priority"
              @change="emit('change')"
          /></label>
          <label
            >等待播放完成<input
              type="checkbox"
              v-model="a.wait"
              @change="emit('change')"
          /></label>
        </template>
      </div>
      <select aria-label="添加动作" value="" @change="addAction(b, $event)">
        <option value="" disabled>＋ 添加动作</option>
        <option value="new">新建动画</option>
        <option value="navigate">跳转页面</option>
        <option value="back">返回上一页</option>
        <optgroup label="复用动画">
          <option v-for="t in library" :key="t.id" :value="t.id">
            {{ t.name }}
          </option>
        </optgroup>
      </select>
    </details>
  </section>
</template>
<style scoped>
.bindings {
  padding: 14px var(--panel-inset);
  border-bottom: 1px solid var(--line-soft);
  font-size: 11px;
}
.bindings header,
.bindings label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.preset,
.binding-card[open],
.action,
details[open] {
  display: grid;
  gap: 6px;
  margin-top: 9px;
}
.action {
  background: #f5f5f7;
  border-radius: 8px;
  padding: 8px;
}
.binding-card {
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
button,
select,
input {
  min-width: 0;
  max-width: 100%;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: white;
  color: inherit;
  padding: 4px 6px;
  font: inherit;
}
label input:not([type='checkbox']) {
  width: 55%;
}
details {
  margin: 8px 0;
}
summary {
  cursor: pointer;
  color: var(--text-secondary);
}
</style>
