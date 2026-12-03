/// <reference types="vite/client" />

interface ProtoWindowControls {
  minimize(): Promise<void>
  toggleMaximize(): Promise<boolean>
  isMaximized(): Promise<boolean>
  close(): Promise<void>
  onMaximizeChange(callback: (maximized: boolean) => void): () => void
}

interface ProtoDesktopInfo {
  readonly files: {
    open():Promise<{token:string; name:string; text:string}|null>
    save(token:string|null, suggested:string, text:string):Promise<{token:string; name:string}|null>
  }
  readonly isDesktop: true
  readonly platform: string
  readonly windowControls: ProtoWindowControls
  readonly versions: {
    readonly electron?: string
    readonly chrome?: string
  }
}

interface Window {
  readonly protoDesktop?: ProtoDesktopInfo
}
