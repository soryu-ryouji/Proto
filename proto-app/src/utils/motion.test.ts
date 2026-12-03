import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement, createStarterProject } from '../data/defaults'
import { lengthOf, sample, track } from './motion'
import { hoverPreset, staggerEntrance } from './presets'
import { findBinding, targetId } from './events'
import { copyLayers } from './layers'

test('关键帧延迟、缓动和中断取样', () => {
  const t = track('self', 'scale', 1, 2, 100, 200)
  assert.equal(sample(t.keys, 0), 1)
  assert.equal(sample(t.keys, 200), 1.75)
  assert.equal(sample(t.keys, 300), 2)
  assert.equal(sample(t.keys, 100, 1.42), 1.42)
})
test('错峰入场与复制后实例目标隔离', () => {
  const project = createStarterProject(),
    page = project.pages[0]
  const { a } = staggerEntrance(
    page,
    page.elements.slice(0, 3),
    project.timelines,
    80,
  )
  assert.equal(lengthOf(project.timelines[0]), 480)
  assert.equal(targetId('图层 2', a, page), page.elements[1].id)
  const src = createElement('button'),
    child = createElement('text')
  src.bindings = [
    {
      id: 'b',
      trigger: 'click',
      actions: [{ ...a, targets: { title: child.id } }],
    },
  ]
  const [copy, title] = copyLayers([src, child])
  const action = copy.bindings![0].actions[0]
  assert.ok(action.kind === 'play')
  assert.equal(action.timeline, a.timeline)
  assert.equal(targetId('title', action, copy), title.id)
  assert.equal(targetId('self', action, copy), copy.id)
})
test('状态机按下拖出回到默认且禁用状态不触发反馈', () => {
  const project = createStarterProject(),
    el = createElement('button')
  hoverPreset(el, project.timelines, 1.08, 140, 120, true)
  assert.equal(findBinding(el, 'pointerdown', '悬停', () => true)?.to, '按下')
  assert.equal(findBinding(el, 'pointerleave', '按下', () => true)?.to, '默认')
  assert.equal(
    findBinding(el, 'pointerenter', '禁用', () => true),
    undefined,
  )
})

test('重新应用预设时保留绑定和时间轴身份', () => {
  const doc = createStarterProject(),
    p = doc.pages[0],
    el = p.elements[0]
  const hover = hoverPreset(el, doc.timelines, 1.08, 160, 120)
  const adjusted = hoverPreset(el, doc.timelines, 1.12, 220, 180)
  assert.equal(adjusted.a.timeline, hover.a.timeline)
  assert.equal(el.bindings?.length, 2)
  assert.equal(doc.timelines.length, 2)
  assert.equal(doc.timelines[0].tracks[0].keys.at(-1)?.value, 1.12)
  const entry = staggerEntrance(p, p.elements, doc.timelines, 80)
  const delayed = staggerEntrance(p, p.elements, doc.timelines, 120)
  assert.equal(entry.a.id, delayed.a.id)
  assert.equal(doc.timelines[2].tracks[1].keys[0].time, 120)
})
