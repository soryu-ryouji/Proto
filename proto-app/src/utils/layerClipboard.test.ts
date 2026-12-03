import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement, createEmptyProject } from '../data/defaults'
import { binding, playAction } from './events'
import { timeline, track } from './motion'
import {
  captureLayers,
  insertLayers,
  pasteLayers,
  readLayers,
} from './layerClipboard'

test('跨页粘贴保留复制时的内容、子层与动画槽绑定', () => {
  const project = createEmptyProject(),
    page = project.pages[0]
  const group = createElement('rectangle'),
    child = createElement('text')
  child.parentId = group.id
  child.text = '原标题'
  const asset = timeline('淡入', [track('标题', 'opacity', 0, 1)])
  group.bindings = [binding('click', [playAction(asset, { 标题: child.id })])]
  project.timelines.push(asset)
  page.elements.push(group, child)
  const clipboard = JSON.stringify(
    captureLayers(project, page, [group.id, child.id]),
  )
  child.text = '新标题'
  const other = createEmptyProject()
  const dest = other.pages[0]
  const ids = pasteLayers(other, dest, readLayers(clipboard)!, 0)
  assert.equal(new Set(ids).size, 2)
  const [copy, title] = dest.elements
  assert.notEqual(copy.id, group.id)
  assert.equal(title.parentId, copy.id)
  assert.equal(title.text, '原标题')
  const action = copy.bindings![0].actions[0]
  assert.ok(action.kind === 'play')
  assert.equal(action.targets['标题'], title.id)
  assert.equal(other.timelines[0].id, asset.id)
})

test('快速复制子层保留层级，贴近边界时副本仍在画布内', () => {
  const page = createEmptyProject().pages[0]
  const parent = createElement('rectangle'),
    child = createElement('button'),
    front = createElement('text')
  child.parentId = parent.id
  child.x = page.canvas.width - child.width
  page.elements.push(parent, child, front)
  const [id] = insertLayers(page, [child], [child.id], 20, true)
  assert.equal(page.elements[2].id, id)
  assert.equal(page.elements[2].parentId, parent.id)
  assert.equal(page.elements[2].x, child.x)
  assert.equal(page.elements[3].id, front.id)
})
test('忽略普通文本和无效的剪贴板内容', () => {
  assert.equal(readLayers('普通文本'), null)
  assert.equal(readLayers('{"version":1}'), null)
})

test('剪切后首次粘贴保留可用的原 ID，再次粘贴产生独立副本', () => {
  const project = createEmptyProject(),
    page = project.pages[0]
  const parent = createElement('rectangle'),
    child = createElement('text')
  child.parentId = parent.id
  page.elements = [parent, child]
  const packet = readLayers(
    JSON.stringify(captureLayers(project, page, [child.id], true)),
  )!
  page.elements = [parent]
  assert.deepEqual(pasteLayers(project, page, packet, 0), [child.id])
  assert.equal(page.elements[1].parentId, parent.id)
  const [next] = pasteLayers(project, page, packet, 20)
  assert.notEqual(next, child.id)
  assert.equal(page.elements[2].parentId, parent.id)
})
