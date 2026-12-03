export type Trigger =
  'click' | 'pointerdown' | 'pointerup' | 'pointerenter' | 'pointerleave'
export type EventType = Trigger | 'pageenter'
export type Property = 'opacity' | 'x' | 'y' | 'scale' | 'rotation'
export type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut'
export interface MotionKey {
  id: string
  time: number
  value: number
  easing: Easing
}
export interface Track {
  id: string
  slot: string
  property: Property
  keys: MotionKey[]
}
export interface Timeline {
  slotNames?: Record<string, string>
  id: string
  name: string
  tracks: Track[]
}
export interface PlayAction {
  id: string
  kind: 'play'
  timeline: string
  targets: Record<string, string>
  wait: boolean
  speed: number
  preset?: 'hover-in' | 'hover-out' | 'button-down' | 'entrance'
  priority: number
}
export type Action =
  | PlayAction
  | { id: string; kind: 'navigate'; page: string }
  | { id: string; kind: 'back' }
export interface Binding {
  id: string
  trigger: EventType
  from?: string
  to?: string
  actions: Action[]
}
export interface InteractionSource {
  id: string
  bindings?: Binding[]
  initialState?: string
  disabledState?: string
}

export type ComponentType =
  | 'text'
  | 'button'
  | 'input'
  | 'image'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'triangle'
export type TextAlignment = 'left' | 'center' | 'right'
export type ViewportName = 'desktop' | 'tablet' | 'mobile'
export type SaveStatus = 'saving' | 'saved' | 'unsaved' | 'local' | 'error'
export type LayoutMode = 'anchors' | 'scale'

export interface NormalizedAnchors {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface ElementLayout {
  mode: LayoutMode
  anchors: NormalizedAnchors
}

export interface ProtoElement extends InteractionSource {
  name?: string
  id: string
  type: ComponentType
  x: number
  y: number
  width: number
  height: number
  text: string
  fontSize: number
  color: string
  background: string
  borderRadius: number
  textAlign: TextAlignment
  layout: ElementLayout
  borderColor?: string
  parentId?: string
  componentId?: string
  partId?: string
  src?: string
}

export type ElementDefaults = Omit<
  ProtoElement,
  'id' | 'type' | 'x' | 'y' | 'layout'
>
export type ElementPatch = Partial<Omit<ProtoElement, 'id' | 'type'>>

export interface ComponentDefinition {
  type: ComponentType
  label: string
  icon: string
  description: string
  defaults: ElementDefaults
}

export interface CanvasSettings {
  width: number
  height: number
  background: string
}

export type CanvasPatch = Partial<CanvasSettings>

export interface Page extends InteractionSource {
  id: string
  name: string
  canvas: CanvasSettings
  elements: ProtoElement[]
}

export interface ComponentGroup {
  id: string
  name: string
  parts: ProtoElement[]
}

export interface Project {
  id: string
  name: string
  updatedAt: string
  startPage: string
  pages: Page[]
  timelines: Timeline[]
  components: ComponentGroup[]
}

export interface ViewportPreset {
  label: string
  width: number
  height: number
}

export interface UpdateElementPayload {
  id: string
  patch: ElementPatch
}

export interface AddComponentOptions {
  type: ComponentType
  x?: number
  y?: number
  centered?: boolean
}

export interface NetworkState {
  enabled: boolean
  urls: string[]
  port: number
}
