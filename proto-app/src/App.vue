<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import AppIcon from './components/AppIcon.vue'
import CanvasBoard from './components/CanvasBoard.vue'
import ComponentLibrary from './components/ComponentLibrary.vue'
import PropertiesPanel from './components/PropertiesPanel.vue'
import {
  createElement,
  createStarterProject,
  duplicateElement,
  VIEWPORTS,
} from './data/defaults'
import { resizeElementsForCanvas } from './utils/constraints'
import {
  ApiError,
  getNetwork,
  getProject,
  readLocalProject,
  saveProject,
  setNetwork,
  writeLocalProject,
} from './api'
import type {
  AddComponentOptions,
  CanvasPatch,
  ComponentType,
  NetworkState,
  Project,
  SaveStatus,
  UpdateElementPayload,
  ViewportName,
} from './types'

const project = reactive<Project>(createStarterProject())
const selectedId = ref<string | null>(null)
const viewport = ref<ViewportName>('desktop')
const previewMode = ref(false)
const loading = ref(true)
const isSaving = ref(false)
const saveStatus = ref<SaveStatus>('unsaved')
const shareOpen = ref(false)
const sharing = ref(false)
const networkUrls = ref<string[]>([])
const networkAvailable = ref(true)
const networkUpdating = ref(false)
const shareContainer = ref<HTMLElement | null>(null)
const desktopControls = window.protoDesktop?.windowControls
const isDesktop = Boolean(window.protoDesktop?.isDesktop && desktopControls)
const isMaximized = ref(false)
let stopMaximizeListener: (() => void) | undefined
type ToastType = 'info' | 'error'
const toast = ref<{ message: string; type: ToastType } | null>(null)
let revision = 0
let toastTimer: ReturnType<typeof setTimeout> | undefined

const selectedElement = computed(() => (
  project.elements.find((element) => element.id === selectedId.value) || null
))

const saveStatusText = computed(() => ({
  saving: '正在保存…',
  saved: '所有更改已保存',
  unsaved: '有未保存更改',
  local: '已保存到浏览器',
  error: '保存失败',
}[saveStatus.value] || '有未保存更改'))

const saveStatusIcon = computed(() => ({
  saving: 'save',
  saved: 'check',
  unsaved: 'info',
  local: 'save',
  error: 'info',
}[saveStatus.value] || 'info'))

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function notify(message: string, type: ToastType = 'info'): void {
  clearTimeout(toastTimer)
  toast.value = { message, type }
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 3200)
}

function ensureProjectName(): void {
  if (!project.name.trim()) {
    project.name = '未命名原型'
    markDirty()
  }
}

function markDirty(): void {
  revision += 1
  if (!isSaving.value) saveStatus.value = 'unsaved'
}

function validProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Project>
  return Boolean(
    typeof candidate.id === 'string'
    && typeof candidate.name === 'string'
    && candidate.canvas
    && Number.isFinite(candidate.canvas.width)
    && Number.isFinite(candidate.canvas.height)
    && typeof candidate.canvas.background === 'string'
    && Array.isArray(candidate.elements),
  )
}

async function loadProject(): Promise<void> {
  loading.value = true
  let loaded: Project | null = null
  let loadedStatus: SaveStatus = 'unsaved'

  try {
    const serverProject = await getProject()
    if (validProject(serverProject)) {
      loaded = serverProject
      loadedStatus = 'saved'
    }
  } catch (error) {
    const localProject = readLocalProject()
    if (validProject(localProject)) {
      loaded = localProject
      loadedStatus = 'local'
    } else if (!(error instanceof ApiError) || error.status !== 404) {
      notify('暂时无法连接本地服务，当前示例可先编辑，保存时会使用浏览器存储。')
    }
  }

  if (!loaded) {
    const localProject = readLocalProject()
    if (validProject(localProject)) {
      loaded = localProject
      loadedStatus = 'local'
    } else {
      loaded = createStarterProject()
    }
  }

  Object.assign(project, structuredClone(loaded))
  saveStatus.value = loadedStatus
  loading.value = false

  try {
    updateNetworkState(await getNetwork())
    networkAvailable.value = true
  } catch {
    networkAvailable.value = false
  }
}

async function persistProject(): Promise<void> {
  if (isSaving.value || loading.value) return
  if (!project.name.trim()) project.name = '未命名原型'

  isSaving.value = true
  saveStatus.value = 'saving'
  const savingRevision = revision
  const snapshot = JSON.parse(JSON.stringify(project)) as Project

  try {
    const saved = await saveProject(snapshot)
    project.updatedAt = saved.updatedAt
    saveStatus.value = revision === savingRevision ? 'saved' : 'unsaved'
    try {
      writeLocalProject(saved)
    } catch {
      // 服务端已经保存，本地备份失败不影响结果。
    }
  } catch (error) {
    try {
      snapshot.updatedAt = new Date().toISOString()
      writeLocalProject(snapshot)
      project.updatedAt = snapshot.updatedAt
      saveStatus.value = revision === savingRevision ? 'local' : 'unsaved'
      notify('本地服务不可用，已改为保存到当前浏览器。')
    } catch {
      saveStatus.value = 'error'
      notify(`保存失败：${errorMessage(error)}`, 'error')
    }
  } finally {
    isSaving.value = false
  }
}

function addComponent(payload: ComponentType | AddComponentOptions): void {
  const options = typeof payload === 'string' ? { type: payload } : payload
  const element = createElement(options.type)
  const index = project.elements.length
  let x = options.x ?? 72 + (index % 6) * 22
  let y = options.y ?? 72 + (index % 6) * 22

  if (options.centered) {
    x -= element.width / 2
    y -= element.height / 2
  }

  element.x = clamp(Math.round(x), 0, project.canvas.width - element.width)
  element.y = clamp(Math.round(y), 0, project.canvas.height - element.height)
  project.elements.push(element)
  selectedId.value = element.id
  markDirty()
}

function updateElement({ id, patch }: UpdateElementPayload): void {
  const element = project.elements.find((item) => item.id === id)
  if (!element) return
  const sanitized: UpdateElementPayload['patch'] = { ...patch }
  const numericKeys = ['x', 'y', 'width', 'height', 'fontSize', 'borderRadius'] as const

  for (const key of numericKeys) {
    if (key in sanitized) {
      const value = Number(sanitized[key])
      if (!Number.isFinite(value)) delete sanitized[key]
      else sanitized[key] = Math.round(value)
    }
  }

  if ('width' in sanitized) sanitized.width = clamp(Number(sanitized.width), 20, project.canvas.width)
  if ('height' in sanitized) sanitized.height = clamp(Number(sanitized.height), 20, project.canvas.height)
  if ('fontSize' in sanitized) sanitized.fontSize = clamp(Number(sanitized.fontSize), 8, 96)
  if ('borderRadius' in sanitized) sanitized.borderRadius = clamp(Number(sanitized.borderRadius), 0, 100)

  Object.assign(element, sanitized)
  markDirty()
}

function updateCanvas(patch: CanvasPatch): void {
  const sanitized: CanvasPatch = { ...patch }
  if ('width' in sanitized) {
    const value = Number(sanitized.width)
    if (Number.isFinite(value)) sanitized.width = clamp(Math.round(value), 320, 1920)
    else delete sanitized.width
  }
  if ('height' in sanitized) {
    const value = Number(sanitized.height)
    if (Number.isFinite(value)) sanitized.height = clamp(Math.round(value), 400, 1600)
    else delete sanitized.height
  }
  const previous = {
    width: project.canvas.width,
    height: project.canvas.height,
  }
  const next = {
    width: sanitized.width ?? previous.width,
    height: sanitized.height ?? previous.height,
  }

  if (next.width !== previous.width || next.height !== previous.height) {
    const resized = resizeElementsForCanvas(project.elements, previous, next)
    resized.forEach((element, index) => {
      Object.assign(project.elements[index], element)
    })
  }

  Object.assign(project.canvas, sanitized)
  markDirty()
}

function changeViewport(name: ViewportName): void {
  const preset = VIEWPORTS[name]
  if (!preset) return
  viewport.value = name
  updateCanvas({ width: preset.width, height: preset.height })
}

function duplicateSelected(): void {
  if (!selectedElement.value) return
  const copy = duplicateElement(selectedElement.value)
  copy.x = clamp(copy.x, 0, project.canvas.width - copy.width)
  copy.y = clamp(copy.y, 0, project.canvas.height - copy.height)
  project.elements.push(copy)
  selectedId.value = copy.id
  markDirty()
}

function deleteSelected(): void {
  if (!selectedElement.value) return
  const index = project.elements.findIndex((element) => element.id === selectedId.value)
  project.elements.splice(index, 1)
  selectedId.value = null
  markDirty()
}

function togglePreview(): void {
  previewMode.value = !previewMode.value
  selectedId.value = null
  shareOpen.value = false
}

function updateNetworkState(state: NetworkState): void {
  sharing.value = Boolean(state.enabled)
  networkUrls.value = Array.isArray(state.urls) ? state.urls : []
}

async function toggleSharing(): Promise<void> {
  if (networkUpdating.value) return
  networkUpdating.value = true
  try {
    updateNetworkState(await setNetwork(!sharing.value))
    networkAvailable.value = true
    notify(sharing.value ? '局域网共享已开启，其他设备现在可以打开链接。' : '局域网共享已关闭。')
  } catch (error) {
    notify(`共享设置失败：${errorMessage(error)}`, 'error')
  } finally {
    networkUpdating.value = false
  }
}

async function copyText(value: string): Promise<void> {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    const input = document.createElement('textarea')
    input.value = value
    input.style.position = 'fixed'
    input.style.opacity = '0'
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    input.remove()
  }
  notify('链接已复制，可发送到同一局域网内的设备。')
}

function handleKeydown(event: KeyboardEvent): void {
  const modifier = event.ctrlKey || event.metaKey
  if (modifier && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void persistProject()
    return
  }

  if (event.key === 'Escape') {
    if (shareOpen.value) shareOpen.value = false
    else if (previewMode.value) togglePreview()
    else selectedId.value = null
    return
  }

  const target = event.target
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName))) return

  if ((event.key === 'Delete' || event.key === 'Backspace') && selectedElement.value && !previewMode.value) {
    event.preventDefault()
    deleteSelected()
  } else if (modifier && event.key.toLowerCase() === 'd' && selectedElement.value && !previewMode.value) {
    event.preventDefault()
    duplicateSelected()
  } else if (selectedElement.value && !previewMode.value && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault()
    const selected = selectedElement.value
    const distance = event.shiftKey ? 10 : 1
    const patch = { x: selected.x, y: selected.y }
    if (event.key === 'ArrowLeft') patch.x -= distance
    if (event.key === 'ArrowRight') patch.x += distance
    if (event.key === 'ArrowUp') patch.y -= distance
    if (event.key === 'ArrowDown') patch.y += distance
    updateElement({ id: selected.id, patch })
  }
}

function closeShareOnOutsideClick(event: PointerEvent): void {
  if (shareOpen.value && shareContainer.value && event.target instanceof Node && !shareContainer.value.contains(event.target)) {
    shareOpen.value = false
  }
}

function minimizeWindow(): void {
  void desktopControls?.minimize()
}

async function toggleWindowMaximize(): Promise<void> {
  if (!desktopControls) return
  isMaximized.value = await desktopControls.toggleMaximize()
}

function closeWindow(): void {
  void desktopControls?.close()
}

function warnBeforeUnload(event: BeforeUnloadEvent): void {
  if (isDesktop) return
  if (saveStatus.value === 'unsaved' || saveStatus.value === 'saving') {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(() => {
  void loadProject()
  if (desktopControls) {
    void desktopControls.isMaximized().then((maximized) => {
      isMaximized.value = maximized
    })
    stopMaximizeListener = desktopControls.onMaximizeChange((maximized) => {
      isMaximized.value = maximized
    })
  }
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('pointerdown', closeShareOnOutsideClick)
  window.addEventListener('beforeunload', warnBeforeUnload)
})

onBeforeUnmount(() => {
  stopMaximizeListener?.()
  clearTimeout(toastTimer)
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('pointerdown', closeShareOnOutsideClick)
  window.removeEventListener('beforeunload', warnBeforeUnload)
})
</script>

<template>
  <div class="app-shell" :class="{ 'preview-mode': previewMode }">
    <header class="topbar" @dblclick.self="toggleWindowMaximize">
      <div class="brand-area" @dblclick="toggleWindowMaximize">
        <div class="brand-mark">P</div>
        <span class="brand-name">Proto</span>
        <span class="brand-badge">BETA</span>
      </div>

      <div class="project-area">
        <div class="project-title-row">
          <input
            v-model="project.name"
            class="project-name"
            :readonly="previewMode"
            aria-label="项目名称"
            maxlength="60"
            @input="markDirty"
            @blur="ensureProjectName"
          />
          <span v-if="previewMode" class="preview-badge">预览模式</span>
        </div>
        <span v-if="!previewMode" class="save-status" :class="`status-${saveStatus}`">
          <AppIcon :name="saveStatusIcon" :size="11" />
          {{ saveStatusText }}
        </span>
      </div>

      <div class="topbar-actions">
        <template v-if="!previewMode">
          <div ref="shareContainer" class="share-container">
            <button
              class="toolbar-button share-trigger"
              :class="{ active: sharing || shareOpen }"
              type="button"
              :disabled="!networkAvailable"
              :title="networkAvailable ? '局域网共享' : '连接本地服务后可用'"
              @click="shareOpen = !shareOpen"
            >
              <AppIcon name="share" :size="16" />
              <span>局域网共享</span>
              <span v-if="sharing" class="online-dot"></span>
              <AppIcon name="chevronDown" :size="13" />
            </button>

            <div v-if="shareOpen" class="share-popover" @pointerdown.stop>
              <div class="popover-heading">
                <span class="popover-icon"><AppIcon name="share" :size="19" /></span>
                <div>
                  <h3>局域网共享</h3>
                  <p>让同一网络内的设备查看和编辑</p>
                </div>
              </div>

              <div class="sharing-setting">
                <div>
                  <strong>允许其他设备访问</strong>
                  <span>{{ sharing ? '共享已开启' : '仅本机可以访问' }}</span>
                </div>
                <button
                  class="switch"
                  :class="{ on: sharing }"
                  type="button"
                  role="switch"
                  :aria-checked="sharing"
                  :disabled="networkUpdating"
                  @click="toggleSharing"
                ><span></span></button>
              </div>

              <div v-if="sharing" class="share-link-area">
                <label>访问链接</label>
                <div class="share-link-field">
                  <AppIcon name="link" :size="15" />
                  <input :value="networkUrls[0] || '未检测到局域网地址'" readonly />
                  <button type="button" :disabled="!networkUrls.length" title="复制链接" @click="copyText(networkUrls[0])">
                    <AppIcon name="copy" :size="15" />
                  </button>
                </div>
                <p v-if="networkUrls.length > 1">检测到多个网卡，已选择第一个地址。</p>
                <p v-if="!networkUrls.length">请检查网络连接后重新打开此面板。</p>
              </div>

              <div class="sharing-note">
                <AppIcon name="info" :size="14" />
                <span>首次开启可能需要允许 Windows 防火墙访问。同时编辑时，后保存的内容会覆盖先保存的内容。</span>
              </div>
            </div>
          </div>

          <span class="toolbar-divider"></span>
          <button class="toolbar-button save-button" type="button" :disabled="isSaving" @click="persistProject">
            <AppIcon name="save" :size="16" />
            {{ isSaving ? '保存中' : '保存' }}
          </button>
        </template>

        <button class="preview-button" type="button" @click="togglePreview">
          <AppIcon :name="previewMode ? 'close' : 'eye'" :size="16" />
          {{ previewMode ? '退出预览' : '预览' }}
          <kbd v-if="previewMode">Esc</kbd>
        </button>

        <div v-if="isDesktop" class="window-controls">
          <button type="button" title="最小化" aria-label="最小化" data-window-control="minimize" @click="minimizeWindow">
            <AppIcon name="minus" :size="15" />
          </button>
          <button
            type="button"
            :title="isMaximized ? '还原' : '最大化'"
            :aria-label="isMaximized ? '还原' : '最大化'"
            data-window-control="maximize"
            @click="toggleWindowMaximize"
          >
            <AppIcon :name="isMaximized ? 'restore' : 'maximize'" :size="14" />
          </button>
          <button class="window-close" type="button" title="关闭" aria-label="关闭" data-window-control="close" @click="closeWindow">
            <AppIcon name="close" :size="15" />
          </button>
        </div>
      </div>
    </header>

    <div class="workspace" :class="{ 'preview-workspace': previewMode }">
      <ComponentLibrary
        v-if="!previewMode"
        :elements="project.elements"
        :selected-id="selectedId"
        @add="addComponent"
        @select="selectedId = $event"
      />
      <CanvasBoard
        :project="project"
        :selected-id="selectedId"
        :preview="previewMode"
        :viewport="viewport"
        @select="selectedId = $event"
        @update-element="updateElement"
        @add="addComponent"
        @update:viewport="changeViewport"
      />
      <PropertiesPanel
        v-if="!previewMode"
        :element="selectedElement"
        :canvas="project.canvas"
        @update-element="updateElement"
        @update-canvas="updateCanvas"
        @duplicate="duplicateSelected"
        @delete="deleteSelected"
      />
    </div>

    <div v-if="loading" class="loading-overlay">
      <div class="loading-brand">P</div>
      <div class="loading-spinner"></div>
      <p>正在打开原型…</p>
    </div>

    <Transition name="toast">
      <div v-if="toast" class="toast-message" :class="`toast-${toast.type}`" role="status">
        <AppIcon :name="toast.type === 'error' ? 'info' : 'check'" :size="16" />
        <span>{{ toast.message }}</span>
        <button type="button" @click="toast = null"><AppIcon name="close" :size="14" /></button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  height: 100vh;
  min-width: 860px;
  flex-direction: column;
  overflow: hidden;
  color: var(--text);
  background: #f2f4f7;
}

.topbar {
  position: relative;
  z-index: 20;
  display: flex;
  height: 65px;
  flex: none;
  align-items: center;
  padding: 0 18px;
  background: #fff;
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;
}

.brand-area {
  display: flex;
  width: 205px;
  flex: none;
  align-items: center;
  gap: 9px;
}

.brand-mark,
.loading-brand {
  display: grid;
  width: 31px;
  height: 31px;
  place-items: center;
  color: #fff;
  background: linear-gradient(145deg, #6366f1, #4338ca);
  border-radius: 8px;
  box-shadow: 0 4px 10px rgb(79 70 229 / 20%);
  font-size: 18px;
  font-weight: 750;
}

.brand-name {
  color: #172554;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.03em;
}

.brand-badge {
  padding: 2px 4px;
  color: #818cf8;
  background: #eef2ff;
  border-radius: 3px;
  font-size: 7px;
  font-weight: 700;
  letter-spacing: 0.07em;
}

.project-area {
  display: flex;
  min-width: 160px;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  padding-left: 17px;
  border-left: 1px solid var(--line);
  -webkit-app-region: no-drag;
}

.project-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.project-name {
  width: min(320px, 100%);
  height: 23px;
  padding: 0 5px;
  margin-left: -5px;
  overflow: hidden;
  color: var(--text);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  outline: none;
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
}

.project-name:not([readonly]):hover {
  background: #f8fafc;
  border-color: #e7eaf0;
}

.project-name:focus {
  background: #fff;
  border-color: #a5b4fc;
  box-shadow: 0 0 0 3px #eef2ff;
}

.save-status {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--text-light);
  font-size: 9px;
}

.status-saved {
  color: #72a188;
}

.status-local {
  color: #a58145;
}

.status-error {
  color: #dc4b4b;
}

.preview-badge {
  padding: 3px 7px;
  color: #15803d;
  background: #f0fdf4;
  border-radius: 4px;
  font-size: 9px;
}

.topbar-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  margin-left: 20px;
  -webkit-app-region: no-drag;
}

.window-controls {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-left: 5px;
  padding-left: 10px;
  border-left: 1px solid var(--line);
  -webkit-app-region: no-drag;
}

.window-controls button {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  padding: 0;
  color: #6e6e73;
  background: transparent;
  border: 0;
  border-radius: 6px;
  transition: color 0.15s, background 0.15s;
}

.window-controls button:hover {
  color: #1d1d1f;
  background: #f5f5f7;
}

.window-controls .window-close:hover {
  color: #fff;
  background: #ff3b30;
}

.toolbar-button,
.preview-button {
  display: flex;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 11px;
  color: var(--text-secondary);
  background: #fff;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
}

.toolbar-button:hover:not(:disabled) {
  background: #f6f7f9;
}

.toolbar-button:disabled {
  opacity: 0.45;
}

.share-trigger.active {
  color: var(--primary);
  background: #f5f5ff;
}

.online-dot {
  width: 6px;
  height: 6px;
  background: #22c55e;
  border-radius: 50%;
  box-shadow: 0 0 0 2px #dcfce7;
}

.toolbar-divider {
  width: 1px;
  height: 20px;
  margin: 0 2px;
  background: var(--line);
}

.save-button {
  border-color: #dfe3e9;
}

.preview-button {
  min-width: 83px;
  color: #fff;
  background: var(--primary);
  border-color: var(--primary);
  box-shadow: 0 3px 7px rgb(79 70 229 / 16%);
}

.preview-button:hover {
  background: #4338ca;
}

.preview-button kbd {
  padding: 1px 3px;
  color: #c7d2fe;
  border: 1px solid rgb(255 255 255 / 22%);
  border-radius: 3px;
  font-family: inherit;
  font-size: 7px;
}

.preview-mode .preview-button {
  color: var(--text-secondary);
  background: #fff;
  border-color: #dfe3e9;
  box-shadow: none;
}

.preview-mode .preview-button kbd {
  color: var(--text-light);
  border-color: var(--line);
}

.workspace {
  display: grid;
  min-height: 0;
  flex: 1;
  grid-template-columns: 224px minmax(0, 1fr) 260px;
}

.preview-workspace {
  grid-template-columns: minmax(0, 1fr);
}

.share-container {
  position: relative;
}

.share-popover {
  position: absolute;
  top: 44px;
  right: 0;
  width: 330px;
  padding: 18px;
  background: #fff;
  border: 1px solid #e2e6ed;
  border-radius: 11px;
  box-shadow: 0 18px 45px rgb(15 23 42 / 16%), 0 3px 10px rgb(15 23 42 / 5%);
  -webkit-app-region: no-drag;
}

.popover-heading {
  display: flex;
  align-items: center;
  gap: 11px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line-soft);
}

.popover-icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: none;
  place-items: center;
  color: var(--primary);
  background: #ededff;
  border-radius: 9px;
}

.popover-heading h3 {
  margin: 0 0 4px;
  font-size: 12px;
}

.popover-heading p {
  margin: 0;
  color: var(--text-light);
  font-size: 9px;
}

.sharing-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 0;
}

.sharing-setting > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sharing-setting strong {
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 600;
}

.sharing-setting > div > span {
  color: var(--text-light);
  font-size: 9px;
}

.switch {
  position: relative;
  width: 34px;
  height: 20px;
  flex: none;
  padding: 0;
  background: #cbd5e1;
  border: 0;
  border-radius: 10px;
  transition: background 0.18s;
}

.switch span {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  background: #fff;
  border-radius: 50%;
  box-shadow: 0 1px 3px rgb(15 23 42 / 20%);
  transition: transform 0.18s;
}

.switch.on {
  background: var(--primary);
}

.switch.on span {
  transform: translateX(14px);
}

.share-link-area {
  padding: 13px;
  background: #f8fafc;
  border: 1px solid #e7ebf1;
  border-radius: 7px;
}

.share-link-area label {
  display: block;
  margin-bottom: 7px;
  color: var(--text-light);
  font-size: 9px;
}

.share-link-field {
  display: flex;
  height: 32px;
  align-items: center;
  gap: 6px;
  padding-left: 8px;
  color: var(--text-light);
  background: #fff;
  border: 1px solid #dfe4eb;
  border-radius: 5px;
}

.share-link-field input {
  width: 100%;
  min-width: 0;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  outline: none;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 9px;
}

.share-link-field button {
  display: grid;
  width: 31px;
  height: 100%;
  flex: none;
  place-items: center;
  color: var(--primary);
  background: transparent;
  border: 0;
  border-left: 1px solid #e5e9ef;
}

.share-link-area p {
  margin: 7px 0 0;
  color: var(--text-light);
  font-size: 8px;
}

.sharing-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding-top: 14px;
  color: var(--text-light);
  font-size: 8px;
  line-height: 1.65;
}

.sharing-note .app-icon {
  flex: none;
  margin-top: 1px;
}

.loading-overlay {
  position: fixed;
  z-index: 100;
  display: flex;
  inset: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #f8fafc;
}

.loading-brand {
  width: 45px;
  height: 45px;
  border-radius: 12px;
  font-size: 25px;
}

.loading-spinner {
  width: 22px;
  height: 22px;
  margin-top: 24px;
  border: 2px solid #e0e7ff;
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.loading-overlay p {
  margin-top: 12px;
  color: var(--text-light);
  font-size: 11px;
}

.toast-message {
  position: fixed;
  z-index: 110;
  bottom: 45px;
  left: 50%;
  display: flex;
  max-width: min(520px, calc(100vw - 40px));
  align-items: center;
  gap: 9px;
  padding: 11px 13px;
  color: #fff;
  background: #293244;
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 8px;
  box-shadow: 0 10px 30px rgb(15 23 42 / 22%);
  font-size: 10px;
  line-height: 1.5;
  transform: translateX(-50%);
}

.toast-message > .app-icon {
  flex: none;
  color: #86efac;
}

.toast-message.toast-error {
  background: #8f3038;
}

.toast-message.toast-error > .app-icon {
  color: #fecaca;
}

.toast-message button {
  display: grid;
  width: 23px;
  height: 23px;
  flex: none;
  place-items: center;
  margin-left: 5px;
  color: rgb(255 255 255 / 70%);
  background: transparent;
  border: 0;
  border-radius: 4px;
}

.toast-message button:hover {
  background: rgb(255 255 255 / 10%);
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.18s, translate 0.18s;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  translate: 0 8px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1180px) {
  .workspace {
    grid-template-columns: 202px minmax(0, 1fr) 240px;
  }

  .brand-area {
    width: 183px;
  }

  .share-trigger > span:not(.online-dot) {
    display: none;
  }
}
</style>
