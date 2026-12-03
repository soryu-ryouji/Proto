import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from '../data/defaults'
import type { LayoutMode, NormalizedAnchors, Project, ProtoElement } from '../types'
import {
  layoutFieldValue,
  patchLayoutField,
  projectWithCanvasSize,
  resizeElementForCanvas,
  resizeElementsForCanvas,
} from './anchors'

const previous = { width: 1000, height: 800 }
const next = { width: 1200, height: 1000 }

function elementWith(anchors: NormalizedAnchors, mode: LayoutMode = 'anchors'): ProtoElement {
  return {
    ...createElement('text', 100, 80),
    width: 200,
    height: 100,
    layout: { mode, anchors },
  }
}

function assertLayout(
  element: ProtoElement,
  expected: { x: number; y: number; width: number; height: number },
): void {
  assert.deepEqual({
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
  }, expected)
}

describe('归一化锚点', () => {
  it('左上点锚保持原位置和尺寸', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 0, maxY: 0 })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 100, y: 80, width: 200, height: 100,
    })
  })

  it('右下点锚保持与右下边缘的距离', () => {
    const element = elementWith({ minX: 1, minY: 1, maxX: 1, maxY: 1 })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 300, y: 280, width: 200, height: 100,
    })
  })

  it('中心点锚保持相对画布中心的偏移', () => {
    const element = elementWith({ minX: 0.5, minY: 0.5, maxX: 0.5, maxY: 0.5 })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 200, y: 180, width: 200, height: 100,
    })
  })

  it('双向拉伸保持两侧距离', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 1, maxY: 1 })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 100, y: 80, width: 400, height: 300,
    })
  })

  it('自定义 Min/Max 按父容器比例改变锚框', () => {
    const element = elementWith({ minX: 0.25, minY: 0, maxX: 0.75, maxY: 0 })
    const result = resizeElementForCanvas(element, previous, next)
    assertLayout(result, { x: 150, y: 80, width: 300, height: 100 })
    assert.equal(result.x - next.width * 0.25, element.x - previous.width * 0.25)
    assert.equal(next.width * 0.75 - result.x - result.width, previous.width * 0.75 - element.x - element.width)
  })

  it('Scale 独立按画布比例更新位置和尺寸', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, 'scale')
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 120, y: 100, width: 240, height: 125,
    })
  })

  it('批量计算不会修改原元素', () => {
    const element = elementWith({ minX: 1, minY: 0, maxX: 1, maxY: 0 })
    const [result] = resizeElementsForCanvas([element], previous, next)
    assert.equal(result.x, 300)
    assert.equal(element.x, 100)
  })

  it('项目级尺寸更新同时替换画布与元素布局', () => {
    const project: Project = {
      id: 'test',
      name: '锚点测试',
      updatedAt: '',
      canvas: { ...previous, background: '#fff' },
      elements: [elementWith({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, 'scale')],
    }
    const result = projectWithCanvasSize(project, next.width, next.height)
    assert.equal(result.canvas.width, 1200)
    assertLayout(result.elements[0], { x: 120, y: 100, width: 240, height: 125 })
    assert.equal(project.canvas.width, 1000)
    assert.equal(project.elements[0].x, 100)
  })
})

describe('锚点偏移字段', () => {
  it('读取四边到锚点的距离', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 1, maxY: 1 })
    assert.equal(layoutFieldValue(element, previous, 'left'), 100)
    assert.equal(layoutFieldValue(element, previous, 'right'), 700)
    assert.equal(layoutFieldValue(element, previous, 'top'), 80)
    assert.equal(layoutFieldValue(element, previous, 'bottom'), 620)
  })

  it('修改左侧偏移时保持右边缘不动', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 1, maxY: 1 })
    assert.deepEqual(patchLayoutField(element, previous, 'left', 50), { x: 50, width: 250 })
  })

  it('修改右侧偏移时保持左边缘不动', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 1, maxY: 1 })
    assert.deepEqual(patchLayoutField(element, previous, 'right', 100), { width: 800 })
  })

  it('修改顶部和底部偏移时保持另一边缘不动', () => {
    const element = elementWith({ minX: 0, minY: 0, maxX: 1, maxY: 1 })
    assert.deepEqual(patchLayoutField(element, previous, 'top', 40), { y: 40, height: 140 })
    assert.deepEqual(patchLayoutField(element, previous, 'bottom', 100), { height: 620 })
  })

  it('点锚 X 偏移使用归一化锚点位置', () => {
    const element = elementWith({ minX: 0.5, minY: 0.5, maxX: 0.5, maxY: 0.5 })
    assert.equal(layoutFieldValue(element, previous, 'x'), -400)
    assert.deepEqual(patchLayoutField(element, previous, 'x', 20), { x: 520 })
  })
})
