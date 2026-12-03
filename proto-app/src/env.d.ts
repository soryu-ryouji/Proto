/// <reference types="vite/client" />

interface ProtoDesktopInfo {
  readonly isDesktop: true
  readonly platform: string
  readonly versions: {
    readonly electron?: string
    readonly chrome?: string
  }
}

interface Window {
  readonly protoDesktop?: ProtoDesktopInfo
}
