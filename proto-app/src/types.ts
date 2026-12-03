export type ComponentType = 'text' | 'button' | 'input' | 'image'
export type TextAlignment = 'left' | 'center' | 'right'
export type ViewportName = 'desktop' | 'tablet' | 'mobile'
export type SaveStatus = 'saving' | 'saved' | 'unsaved' | 'local' | 'error'
export type HorizontalConstraint = 'left' | 'center' | 'right' | 'stretch' | 'scale'
export type VerticalConstraint = 'top' | 'center' | 'bottom' | 'stretch' | 'scale'

export interface AnchorConstraints {
  horizontal: HorizontalConstraint
  vertical: VerticalConstraint
}

export interface ProtoElement {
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
  constraints: AnchorConstraints
  borderColor?: string
  src?: string
}

export type ElementDefaults = Omit<ProtoElement, 'id' | 'type' | 'x' | 'y' | 'constraints'>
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

export interface Project {
  id: string
  name: string
  updatedAt: string
  canvas: CanvasSettings
  elements: ProtoElement[]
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
