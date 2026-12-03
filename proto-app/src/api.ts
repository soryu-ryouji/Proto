import type { NetworkState, Project } from './types'

const LOCAL_PROJECT_KEY = 'proto-project-backup'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(url, { ...options, headers })
  if (!response.ok) {
    let message = `请求失败（${response.status}）`
    try {
      const body = await response.json() as { error?: string }
      message = body.error || message
    } catch {
      // 保留 HTTP 状态错误信息。
    }
    throw new ApiError(message, response.status)
  }

  return response.json() as Promise<T>
}

export function getProject(): Promise<Project> {
  return request<Project>('/api/project')
}

export function saveProject(project: Project): Promise<Project> {
  return request<Project>('/api/project', {
    method: 'PUT',
    body: JSON.stringify(project),
  })
}

export function getNetwork(): Promise<NetworkState> {
  return request<NetworkState>('/api/network')
}

export function setNetwork(enabled: boolean): Promise<NetworkState> {
  return request<NetworkState>('/api/network', {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
}

export function readLocalProject(): unknown {
  try {
    const value = localStorage.getItem(LOCAL_PROJECT_KEY)
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}

export function writeLocalProject(project: Project): void {
  localStorage.setItem(LOCAL_PROJECT_KEY, JSON.stringify(project))
}
