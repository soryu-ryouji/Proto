import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from '../data/defaults'
import type { AnchorConstraints, Project, ProtoElement } from '../types'
import {
  projectWithCanvasSize,
  resizeElementForCanvas,
  resizeElementsForCanvas,
} from './constraints'

const previous = { width: 1000, height: 800 }
const next = { width: 1200, height: 1000 }

function elementWith(constraints: AnchorConstraints): ProtoElement {
  return {
    ...createElement('text', 100, 80),
    width: 200,
    height: 100,
    constraints,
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

describe('画布锚点约束', () => {
  it('左上锚保持原位置和尺寸', () => {
    const element = elementWith({ horizontal: 'left', vertical: 'top' })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 100, y: 80, width: 200, height: 100,
    })
  })

  it('右下锚保持与右下边缘的距离', () => {
    const element = elementWith({ horizontal: 'right', vertical: 'bottom' })
    const result = resizeElementForCanvas(element, previous, next)
    assertLayout(result, { x: 300, y: 280, width: 200, height: 100 })
    assert.equal(previous.width - element.x, next.width - result.x)
    assert.equal(previous.height - element.y, next.height - result.y)
  })

  it('中心锚保持相对画布中心的偏移', () => {
    const element = elementWith({ horizontal: 'center', vertical: 'center' })
    const result = resizeElementForCanvas(element, previous, next)
    assertLayout(result, { x: 200, y: 180, width: 200, height: 100 })
    assert.equal(element.x - previous.width / 2, result.x - next.width / 2)
    assert.equal(element.y - previous.height / 2, result.y - next.height / 2)
  })

  it('双向拉伸保持两侧距离', () => {
    const element = elementWith({ horizontal: 'stretch', vertical: 'stretch' })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 100, y: 80, width: 400, height: 300,
    })
  })

  it('Scale 分别按水平与垂直比例更新位置和尺寸', () => {
    const element = elementWith({ horizontal: 'scale', vertical: 'scale' })
    assertLayout(resizeElementForCanvas(element, previous, next), {
      x: 120, y: 100, width: 240, height: 125,
    })
  })

  it('批量计算不会修改原元素', () => {
    const element = elementWith({ horizontal: 'right', vertical: 'top' })
    const [result] = resizeElementsForCanvas([element], previous, next)
    assert.equal(result.x, 300)
    assert.equal(element.x, 100)
  })

  it('项目级尺寸更新同时替换画布与元素布局', () => {
    const project: Project = {
      id: 'test',
      name: '约束测试',
      updatedAt: '',
      canvas: { ...previous, background: '#fff' },
      elements: [elementWith({ horizontal: 'scale', vertical: 'scale' })],
    }
    const result = projectWithCanvasSize(project, next.width, next.height)
    assert.equal(result.canvas.width, 1200)
    assertLayout(result.elements[0], { x: 120, y: 100, width: 240, height: 125 })
    assert.equal(project.canvas.width, 1000)
    assert.equal(project.elements[0].x, 100)
  })
})
