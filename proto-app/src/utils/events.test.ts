import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement, createStarterProject } from '../data/defaults'
import {
  binding,
  createDispatcher,
  playAction,
  replacePageTarget,
} from './events'
import { timeline, track } from './motion'

function fixture() {
  const page = createStarterProject().pages[0],
    p = createElement('rectangle'),
    child = createElement('button')
  child.parentId = p.id
  page.elements = [p, child]
  const t = timeline('退出', [track('self', 'opacity', 1, 0)])
  const a = playAction(t)
  const output: string[] = []
  let finish: (ok: boolean) => void = () => {}
  const d = createDispatcher(
    () => page,
    () => [t],
    () => {
      output.push('play')
      return new Promise((done) => {
        finish = done
      })
    },
    (target) => output.push(target),
  )
  p.bindings = [
    binding('click', [{ id: 'p', kind: 'navigate', page: 'parent' }]),
  ]
  child.bindings = [
    binding('click', [a, { id: 'n', kind: 'navigate', page: 'details' }]),
  ]
  return { page, p, child, output, d, a, done: (ok: boolean) => finish(ok) }
}
test('最近的有效绑定独占点击，等待完成后再导航', async () => {
  const f = fixture()
  f.d.dispatch([f.child, f.p], 'click')
  assert.deepEqual(f.output, ['play'])
  f.done(true)
  await Promise.resolve()
  assert.deepEqual(f.output, ['play', 'details'])
})
test('离开页面或接管轨道后不会执行排队的跳转', async () => {
  for (const leave of [true, false]) {
    const f = fixture()
    f.d.dispatch([f.child, f.p], 'click')
    if (leave) f.d.reset()
    f.done(leave)
    await Promise.resolve()
    assert.deepEqual(f.output, ['play'])
  }
})
test('删除绑定和失效动作允许父层处理', () => {
  const f = fixture()
  delete f.child.bindings
  f.d.dispatch([f.child, f.p], 'click')
  assert.deepEqual(f.output, ['parent'])
  replacePageTarget(f.p, 'parent', '')
  f.d.dispatch([f.p], 'click')
  assert.deepEqual(f.output, ['parent'])
})

test('禁用状态阻止通用动作和父层点击，允许显式状态过渡', () => {
  const f = fixture()
  f.child.disabledState = '禁用'
  f.child.initialState = '禁用'
  f.d.dispatch([f.child, f.p], 'click')
  assert.deepEqual(f.output, [])
  f.child.bindings!.push({ ...binding('pointerup'), from: '禁用', to: '默认' })
  f.d.dispatch([f.child], 'pointerup')
  f.d.dispatch([f.child, f.p], 'click')
  assert.deepEqual(f.output, ['play'])
})
