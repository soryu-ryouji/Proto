import type {
  ComponentDefinition,
  ComponentType,
  Project,
  ProtoElement,
  ViewportName,
  ViewportPreset,
} from '../types'

export const shapes = { rectangle: '矩形', ellipse: '椭圆', line: '直线', triangle: '三角形' } as const
const shapeStyles = {
  rectangle: { background: '#dce8f5', borderRadius: 14 },
  ellipse: { background: '#a9d9cd', borderRadius: 0 },
  line: { background: '#bac3d0', borderRadius: 0 },
  triangle: { background: '#b8c5e9', borderRadius: 0 },
} satisfies Record<keyof typeof shapes, { background: string; borderRadius: number }>

export function isShape(type: ComponentType) { return type in shapes }

export const COMPONENT_TYPES: ComponentDefinition[] = [
  {
    type: 'text',
    label: '文本',
    icon: 'text',
    description: '标题或正文',
    defaults: {
      width: 280,
      height: 56,
      text: '这是一段文本',
      fontSize: 17,
      color: '#25272b',
      background: 'transparent',
      borderRadius: 0,
      textAlign: 'left',
    },
  },
  {
    type: 'button',
    label: '按钮',
    icon: 'button',
    description: '操作与提交',
    defaults: {
      width: 144,
      height: 44,
      text: '按钮',
      fontSize: 15,
      color: '#ffffff',
      background: '#0066cc',
      borderRadius: 11,
      textAlign: 'center',
    },
  },
  {
    type: 'input',
    label: '输入框',
    icon: 'input',
    description: '表单输入',
    defaults: {
      width: 260,
      height: 44,
      text: '请输入内容',
      fontSize: 14,
      color: '#30343a',
      background: '#f8f9fb',
      borderColor: '#cdd2d9',
      borderRadius: 11,
      textAlign: 'left',
    },
  },
  {
    type: 'image',
    label: '图片',
    icon: 'image',
    description: '图片或占位',
    defaults: {
      width: 240,
      height: 160,
      text: '图片占位',
      src: '',
      fontSize: 14,
      color: '#415b78',
      background: '#e7eef7',
      borderRadius: 16,
      textAlign: 'center',
    },
  },
  ...(Object.keys(shapes) as (keyof typeof shapes)[]).map((type): ComponentDefinition => ({
    type, label: shapes[type], icon: type, description: '',
    defaults: {
      width: type === 'line' ? 180 : 120, height: type === 'line' ? 2 : 100,
      text: shapes[type], color: '#30343a', fontSize: 14, textAlign: 'center',
      ...shapeStyles[type],
    },
  })),
]

export const VIEWPORTS: Record<ViewportName, ViewportPreset> = {
  desktop: { label: '桌面', width: 960, height: 600 },
  tablet: { label: '平板', width: 768, height: 700 },
  mobile: { label: '手机', width: 375, height: 667 },
}

export function createId(): string {
  return `element-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function createElement(type: ComponentType, x = 80, y = 80): ProtoElement {
  const definition = COMPONENT_TYPES.find((item) => item.type === type)
  if (!definition) throw new Error(`未知组件类型：${type}`)

  return {
    id: createId(),
    type,
    x: Math.round(x),
    y: Math.round(y),
    layout: {
      mode: 'anchors',
      anchors: {
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0,
      },
    },
    ...structuredClone(definition.defaults),
  }
}

export function duplicateElement(element: ProtoElement): ProtoElement {
  const copy = JSON.parse(JSON.stringify(element)) as ProtoElement
  return {
    ...copy,
    id: createId(),
    x: element.x + 20,
    y: element.y + 20,
  }
}

export function layerName(element: ProtoElement):string {
  return element.name?.trim() || element.text.split('\n')[0] || COMPONENT_TYPES.find(c=>c.type===element.type)?.label || element.type
}
export function createEmptyProject():Project {
  const home = createId()
  return {id:createId(),name:'未命名项目',updatedAt:'',startPage:home,components:[],timelines:[],
    pages:[{id:home,name:'首页',canvas:{width:960,height:600,background:'#ffffff'},elements:[]}]}
}

export function createStarterProject(): Project {
  return {
    id: 'default',
    name: '我的第一个原型',
    updatedAt: '',
    startPage: 'home',
    timelines: [],
    components: [],
    pages: [{ id: 'home', name: '首页',
      canvas: {
        width: 960,
        height: 600,
        background: '#ffffff',
      },
      elements: [
        {
          ...createElement('text', 72, 72),
          width: 480,
          height: 52,
          text: '从一个好想法开始',
          fontSize: 36,
          color: '#1d2025',
        },
        {
          ...createElement('text', 72, 138),
          width: 450,
          height: 58,
          text: '拖入组件、调整属性，快速把产品思路变成可交互的页面原型。',
          fontSize: 16,
          color: '#59616d',
        },
        {
          ...createElement('input', 72, 254),
          width: 320,
          height: 48,
          text: '输入你的邮箱',
        },
        {
          ...createElement('button', 72, 322),
          width: 160,
          height: 48,
          text: '立即体验',
          fontSize: 16,
        },
        {
          ...createElement('image', 600, 72),
          width: 280,
          height: 298,
          text: '产品视觉图',
          borderRadius: 16,
        },
        {
          ...createElement('text', 600, 402),
          width: 280,
          height: 64,
          text: '这是一个示例页面\n你可以自由修改或删除',
          fontSize: 14,
          color: '#59616d',
          textAlign: 'center',
        },
      ],
    }],
  }
}
