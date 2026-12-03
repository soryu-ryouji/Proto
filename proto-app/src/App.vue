<script setup lang="ts">
import { copyLayers, descendants, moveLayers, type Placement } from './utils/layers'
import {captureLayers,insertLayers,layerMime,pasteLayers,readLayers} from './utils/layerClipboard'
import RenameInput from './components/RenameInput.vue'
import AnimationTimeline from './components/AnimationTimeline.vue'
import EventBindingsPanel from './components/EventBindingsPanel.vue'
import { binding, playAction, remapTargets, replacePageTarget } from './utils/events'
import { timeline, track } from './utils/motion'
import { validProject } from './utils/projectFormat'
import {openProjectFile,writeProjectFile,type ProjectFile} from './utils/projectFiles'
import QRCode from 'qrcode'
import { watch, computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import AppIcon from './components/AppIcon.vue'
import CanvasBoard from './components/CanvasBoard.vue'
import ComponentLibrary from './components/ComponentLibrary.vue'
import PropertiesPanel from './components/PropertiesPanel.vue'
import {
  createId,
  createElement,
  createStarterProject,
  createEmptyProject,
  layerName,

  VIEWPORTS,
} from './data/defaults'
import { resizeElementsForCanvas } from './utils/anchors'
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
  InteractionSource,
  Project,
  Page,
  ProtoElement,
  SaveStatus,
  UpdateElementPayload,
  ViewportName,
} from './types'

const project = reactive<Project>(createStarterProject())
const selectedId = ref<string | null>(null)
const viewport = computed(() => (Object.keys(VIEWPORTS) as ViewportName[]).find(key =>
  VIEWPORTS[key].width === page.value.canvas.width && VIEWPORTS[key].height === page.value.canvas.height
))
const presentation = location.pathname === '/present' || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const previewMode = ref(presentation)
const activePage = ref(project.startPage)
const page = computed(() => project.pages.find(p => p.id === activePage.value) || project.pages[0])
const multi = ref<string[]>([])
const tab = ref('组件')
const backStack: string[] = []
let editPage = ''
const past = ref<string[]>([])
const future = ref<string[]>([])
let previous = ''
let gesture = false
let recorded = false
function historyState() {
  return JSON.stringify({ project, page: activePage.value })
}
function beginGesture() { gesture = true; recorded = false }
function endGesture() { gesture = false }
function restore(redo: boolean) {
  const from = redo ? future : past
  const to = redo ? past : future
  const snapshot = from.value.pop()
  if (!snapshot) return
  to.value.push(historyState())
  const state = JSON.parse(snapshot)
  Object.assign(project, state.project)
  selectPage(state.page)
  revision++
  fileDirty.value=true
  saveStatus.value = 'unsaved'
  previous = historyState()
}
function selectPage(id: string) {
  activePage.value = id
  selectLayer(null)
  previous = historyState()
}
function selectLayer(id: string | null, additive = false) {
  const ids = additive ? [...multi.value] : []
  if (id && !ids.includes(id)) ids.push(id)
  else if (id) ids.splice(ids.indexOf(id), 1)
  multi.value = ids
  selectedId.value = ids.at(-1) || null
}
function newPage(copy: boolean) {
  const source = page.value
  const id = createId()
  const next: Page = { id, name: copy ? source.name + ' 副本' : '页面 ' + (project.pages.length + 1),
    canvas: { ...source.canvas }, elements: copy ? copyLayers(source.elements, 0).map(el => {
      replacePageTarget(el, source.id, id)
      return el
    }) : [] }
  if(copy && source.bindings){
    next.bindings=JSON.parse(JSON.stringify(source.bindings))
    remapTargets(next,new Map(source.elements.map((el,i)=>[el.id,next.elements[i].id])))
    replacePageTarget(next,source.id,id)
  }
  project.pages.push(next)
  activePage.value = id
  selectLayer(null)
  markDirty()
}
function renamePage(event:Event){
  const input=event.target as HTMLInputElement
  page.value.name=input.value.trim() || page.value.name
  input.value=page.value.name
  markDirty()
}
function removePage() {
  if (project.pages.length < 2) return
  const id = page.value.id
  project.pages = project.pages.filter(p => p.id !== id)
  if (project.startPage === id) project.startPage = project.pages[0].id
  project.pages.forEach(p=>replacePageTarget(p,id,''))
  for (const elements of [...project.pages.map(p => p.elements), ...project.components.map(c => c.parts)]) {
    for (const el of elements) replacePageTarget(el, id, '')
  }
  activePage.value = project.startPage
  selectLayer(null)
  markDirty()
}
function navigate(action?: string) {
  if (!previewMode.value || !action) return
  if (action === 'back') activePage.value = backStack.pop() || activePage.value
  else if (project.pages.some(p => p.id === action) && action !== activePage.value) {
    backStack.push(activePage.value)
    activePage.value = action
  }
}
function setSelection(ids: string[]) {
  multi.value = ids
  selectedId.value = ids.at(-1) || null
}
function placeLayers(ids: string[], target: ProtoElement, placement: Placement) {
  page.value.elements = moveLayers(page.value.elements, ids, target, placement)
  markDirty()
}
function translate(ids: string[], dx: number, dy: number) {
  for (const el of descendants(page.value.elements, ids)) {
    el.x += dx
    el.y += dy
  }
  markDirty()
}
const libraryHover = ref(false)
function hoverLibrary(active: boolean) {
  libraryHover.value = active
  if (active) tab.value = '组件'
}
function makeComponent() {
  const id = createId()
  const parts = descendants(page.value.elements, multi.value).map(el => {
    el.componentId = id
    el.partId = createId()
    return JSON.parse(JSON.stringify(el)) as ProtoElement
  })
  if (!parts.length) return
  const partIds=new Set(parts.map(part=>part.id))
  for(const part of parts)for(const b of part.bindings || [])for(const a of b.actions){
    if(a.kind==='play')for(const [slot,target] of Object.entries(a.targets))if(!partIds.has(target))delete a.targets[slot]
  }
  project.components.push({ id, name: layerName(parts[0]), parts })
  markDirty()
}
function insertComponent(parts: ProtoElement[]) {
  const copies = copyLayers(parts)
  page.value.elements.push(...copies)
  multi.value = copies.map(el => el.id)
  selectedId.value = copies[0].id
  markDirty()
}
const demoError = ref(false)
const loading = ref(true)
const isSaving = ref(false)
const renamingComponent=ref<string|null>(null)
const fileBusy = ref(false)
const fileDirty = ref(false)
const documentVersion=ref(0)
const libraryPanel=ref<InstanceType<typeof ComponentLibrary>|null>(null)
const currentFile = shallowRef<ProjectFile|null>(null)
const fileMenu = ref<HTMLDetailsElement|null>(null)
function closeFileMenu(){if(fileMenu.value)fileMenu.value.open=false}
function replaceDocument(next:Project,file:ProjectFile|null){
  documentVersion.value++
  Object.assign(project,next)
  currentFile.value=file
  previewMode.value=false
  editRef.value=null
  renamingComponent.value=null
  shareOpen.value=false
  backStack.length=0
  selectPage(project.startPage)
  past.value=[];future.value=[]
  revision++
  fileDirty.value=false
  saveStatus.value=file?'saved':'unsaved'
}
function confirmReplace(){
  return !fileDirty.value || window.confirm('当前项目有未保存的更改。放弃这些更改并切换项目？')
}
function newDocument(){
  closeFileMenu()
  if(fileBusy.value||isSaving.value||loading.value||!confirmReplace())return
  replaceDocument(createEmptyProject(),null)
}
async function openDocument(){
  closeFileMenu()
  if(fileBusy.value||isSaving.value||loading.value)return
  fileBusy.value=true
  try{
    const result=await openProjectFile()
    if(!result)return
    const next=normalizeProject(JSON.parse(result.text.replace(/^\uFEFF/,'')))
    if(!validProject(next))throw new Error('不是有效的 Proto 项目文件')
    next.timelines??=[]
    if(confirmReplace())replaceDocument(next,result.file)
  }catch(error){if(!(error instanceof DOMException && error.name==='AbortError'))notify('打开失败：'+errorMessage(error),'error')}
  finally{fileBusy.value=false}
}
async function saveDocument(asCopy=false){
  closeFileMenu()
  if(fileBusy.value||isSaving.value||loading.value)return
  ensureProjectName()
  fileBusy.value=true
  const version=revision
  const snapshot=JSON.parse(JSON.stringify(project)) as Project
  snapshot.updatedAt=new Date().toISOString()
  try{
    const file=await writeProjectFile(snapshot,asCopy?null:currentFile.value)
    if(!file)return
    currentFile.value=file
    fileDirty.value=revision!==version
    await persistProject(snapshot,version)
  }catch(error){if(!(error instanceof DOMException && error.name==='AbortError'))notify('文件保存失败：'+errorMessage(error),'error')}
  finally{fileBusy.value=false}
}
const saveStatus = ref<SaveStatus>('unsaved')
const shareOpen = ref(false)
const sharing = ref(false)
const networkUrls = ref<string[]>([])
const qrCode = ref('')
watch(() => networkUrls.value[0], async (url, _, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  qrCode.value = ''
  if (url) {
    const image = await QRCode.toDataURL(url, { width: 168, margin: 4 })
    if (active) qrCode.value = image
  }
})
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

const timelineBoard = ref<InstanceType<typeof CanvasBoard> | null>(null)
const editRef=ref<{source:string;b:string;a:string}|null>(null)
function showAnimation(source:string,b:string,a:string){
  editRef.value={source,b,a}
  timelineBoard.value?.openTimeline()
}
const animations=computed(()=>{
  const entries=[]
  for(const source of [page.value,...page.value.elements] as InteractionSource[]){
    for(const b of source.bindings || [])for(const a of b.actions){
      if(a.kind!=='play')continue
      const asset=project.timelines.find(t=>t.id===a.timeline)
      if(asset)entries.push({source,b,a,asset,key:[source.id,b.id,a.id].join('/')})
    }
  }
  return entries
})
const editing=computed(()=>animations.value.find(e=>e.source.id===editRef.value?.source&&e.b.id===editRef.value.b&&e.a.id===editRef.value.a) ||
  animations.value.find(e=>e.source.id===(selectedId.value || page.value.id)) || animations.value[0])
function timelineChange(){timelineBoard.value?.reset();markDirty()}
watch(()=>editing.value?.key,()=>{if(!previewMode.value)timelineBoard.value?.reset()})
function newTimeline(){
  const source:InteractionSource=selectedElement.value||page.value
  const slot=selectedElement.value?'self':'图层 1'
  const asset=timeline('动画 '+(project.timelines.length+1),[track(slot,'opacity',0,1)])
  const a=playAction(asset,slot==='self'?{}:{[slot]:page.value.elements[0]?.id||''})
  const trigger=selectedElement.value?'click':'pageenter'
  const b=source.bindings?.find(item=>item.trigger===trigger&&!item.from)||binding(trigger)
  if(!source.bindings?.includes(b))(source.bindings??=[]).push(b)
  b.actions.push(a)
  project.timelines.push(asset)
  timelineChange()
  showAnimation(source.id,b.id,a.id)
}
function audition(at:number,animate:boolean){
  const ctx=editing.value
  if(ctx)timelineBoard.value?.audition(ctx.asset,ctx.a,ctx.source,at,animate)
}
const selectedElement = computed(() => (
  page.value.elements.find((element) => element.id === selectedId.value) || null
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
  const current = historyState()
  if (current === previous) return
  if (previous && (!gesture || !recorded)) {
    past.value.push(previous)
    if (past.value.length > 80) past.value.shift()
    future.value = []
    recorded = true
  }
  previous = current
  revision += 1
  fileDirty.value=true
  if (!isSaving.value) saveStatus.value = 'unsaved'
}

function normalizeProject(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value
  if ('pages' in value) return value
  if ('canvas' in value && 'elements' in value && Array.isArray(value.elements)) {
    const { canvas, elements, ...metadata } = value
    return { ...metadata, startPage: 'home', components: [], pages: [{ id: 'home', name: '首页', canvas, elements }] }
  }
  return value
}
async function loadProject(): Promise<void> {
  loading.value = true
  let loaded: Project | null = null
  let loadedStatus: SaveStatus = 'unsaved'

  try {
    const serverProject = normalizeProject(await getProject())
    if (validProject(serverProject)) {
      loaded = serverProject
      loadedStatus = 'saved'
    }
  } catch (error) {
    const localProject = normalizeProject(readLocalProject())
    if (!presentation && validProject(localProject)) {
      loaded = localProject
      loadedStatus = 'local'
    } else if (!(error instanceof ApiError) || error.status !== 404) {
      if (!presentation) notify('暂时无法连接本地服务，当前示例可先编辑，保存时会使用浏览器存储。')
    }
  }

  if (!loaded && presentation) {
    loading.value = false
    demoError.value = true
    return
  }
  if (!loaded) {
    const localProject = normalizeProject(readLocalProject())
    if (!presentation && validProject(localProject)) {
      loaded = localProject
      loadedStatus = 'local'
    } else {
      loaded = createStarterProject()
    }
  }

  loaded.timelines ??= []
  Object.assign(project, structuredClone(loaded))
  selectPage(project.startPage)
  saveStatus.value = loadedStatus
  loading.value = false

  try {
    updateNetworkState(await getNetwork())
    networkAvailable.value = true
  } catch {
    networkAvailable.value = false
  }
}

async function persistProject(snapshot:Project = JSON.parse(JSON.stringify(project)), savingRevision=revision): Promise<void> {
  if (isSaving.value || loading.value) return
  if (!project.name.trim()) project.name = '未命名原型'

  isSaving.value = true
  saveStatus.value = 'saving'
  if (!snapshot.name.trim()) snapshot.name = project.name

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
  const index = page.value.elements.length
  let x = options.x ?? 72 + (index % 6) * 22
  let y = options.y ?? 72 + (index % 6) * 22

  if (options.centered) {
    x -= element.width / 2
    y -= element.height / 2
  }

  element.x = clamp(Math.round(x), 0, page.value.canvas.width - element.width)
  element.y = clamp(Math.round(y), 0, page.value.canvas.height - element.height)
  page.value.elements.push(element)
  selectLayer(element.id)
  markDirty()
}

function updateElement({ id, patch }: UpdateElementPayload): void {
  const element = page.value.elements.find((item) => item.id === id)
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

  if ('width' in sanitized) sanitized.width = clamp(Number(sanitized.width), 20, page.value.canvas.width)
  if ('height' in sanitized) sanitized.height = clamp(Number(sanitized.height), element.type === 'line' ? 1 : 20, page.value.canvas.height)
  if ('fontSize' in sanitized) sanitized.fontSize = clamp(Number(sanitized.fontSize), 8, 96)
  if ('borderRadius' in sanitized) sanitized.borderRadius = clamp(Number(sanitized.borderRadius), 0, 100)

  if (element.componentId) {
    const shared = { ...sanitized }
    for (const key of ['x', 'y', 'text', 'name', 'bindings', 'initialState', 'disabledState', 'layout'] as const) delete shared[key]
    const group = project.components.find(c => c.id === element.componentId)
    const targets = [...(group?.parts || []), ...project.pages.flatMap(p => p.elements)]
    for (const target of targets) {
      if (target.componentId === element.componentId && target.partId === element.partId) Object.assign(target, shared)
    }
  }
  if (sanitized.x !== undefined || sanitized.y !== undefined) {
    const dx = (sanitized.x ?? element.x) - element.x
    const dy = (sanitized.y ?? element.y) - element.y
    for (const child of descendants(page.value.elements, [id])) {
      if (child === element) continue
      child.x += dx
      child.y += dy
    }
  }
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
    width: page.value.canvas.width,
    height: page.value.canvas.height,
  }
  const next = {
    width: sanitized.width ?? previous.width,
    height: sanitized.height ?? previous.height,
  }

  if (next.width !== previous.width || next.height !== previous.height) {
    const resized = resizeElementsForCanvas(page.value.elements, previous, next)
    resized.forEach((element, index) => {
      Object.assign(page.value.elements[index], element)
    })
  }

  Object.assign(page.value.canvas, sanitized)
  markDirty()
}

function changeViewport(name: ViewportName): void {
  const preset = VIEWPORTS[name]
  if (!preset) return
  updateCanvas({ width: preset.width, height: preset.height })
}

function duplicateSelected(): void {
  if (!selectedElement.value) return
  const source=descendants(page.value.elements,multi.value)
  setSelection(insertLayers(page.value,source,multi.value,20,true))
  markDirty()
}

function deleteSelected(): void {
  if (!selectedElement.value) return
  const removed = new Set(descendants(page.value.elements, multi.value).map(el => el.id))
  page.value.elements = page.value.elements.filter(el => !removed.has(el.id))
  selectLayer(null)
  markDirty()
}

function togglePreview(): void {
  if (presentation) return
  if (!previewMode.value) editPage = activePage.value
  activePage.value = previewMode.value ? editPage : project.startPage
  backStack.length = 0
  selectLayer(null)
  previewMode.value = !previewMode.value
  previous = historyState()
  selectedId.value = null
  shareOpen.value = false
}

function updateNetworkState(state: NetworkState): void {
  sharing.value = Boolean(state.enabled)
  networkUrls.value = Array.isArray(state.urls) ? state.urls.map(url => url + '/present') : []
}

async function toggleSharing(): Promise<void> {
  if (networkUpdating.value || fileBusy.value || isSaving.value) return
  networkUpdating.value = true
  try {
    if (!sharing.value) {
      await persistProject()
      if (saveStatus.value !== 'saved') throw new Error('请先将项目保存到本机服务')
    }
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

function layerShortcutAllowed(target: EventTarget | null) {
  if (previewMode.value || presentation || loading.value || fileBusy.value) return false
  return !(target instanceof Element && (target.closest('input,textarea,select:not([data-page-picker]),.bindings,.timeline,.asset-picker') ||
    (target instanceof HTMLElement && target.isContentEditable)))
}
function copySelection(event: ClipboardEvent) {
  if (event.defaultPrevented || !event.clipboardData || !layerShortcutAllowed(event.target) || !selectedElement.value) return
  const cut = event.type === 'cut'
  const layers = captureLayers(project,page.value,multi.value,cut)
  event.clipboardData.setData(layerMime,JSON.stringify(layers))
  event.clipboardData.setData('text/plain',layers.fragment.pages[0].elements.map(layerName).join('\n'))
  event.preventDefault()
  if(cut)deleteSelected()
}
let lastPaste: {id:string; page:Page; count:number} | null = null
function pasteSelection(event: ClipboardEvent) {
  if (event.defaultPrevented || !event.clipboardData || !layerShortcutAllowed(event.target)) return
  const data = readLayers(event.clipboardData.getData(layerMime))
  if(!data)return
  event.preventDefault()
  const count = lastPaste?.id===data.id && lastPaste.page===page.value ? lastPaste.count+1 : 0
  const samePage = data.fragment.id===project.id && data.fragment.startPage===page.value.id
  const offset = 20 * (count + (samePage && !data.cut ? 1 : 0))
  setSelection(pasteLayers(project,page.value,data,offset))
  lastPaste={id:data.id,page:page.value,count}
  markDirty()
}

function handleKeydown(event: KeyboardEvent): void {
  if (presentation || event.defaultPrevented || event.isComposing) return
  const modifier = event.ctrlKey || event.metaKey
  const key=event.key.toLowerCase()
  if(!previewMode.value && modifier && ['s','n','o'].includes(key)){
    event.preventDefault()
    if(document.activeElement instanceof HTMLInputElement)document.activeElement.blur()
    if(key==='s')void saveDocument(event.shiftKey)
    else if(key==='n')newDocument()
    else void openDocument()
    return
  }
  if (event.key === 'Escape') {
    if(fileMenu.value?.open)closeFileMenu()
    else if (shareOpen.value) shareOpen.value = false
    else if (previewMode.value) togglePreview()
    else selectLayer(null)
    return
  }

  const target = event.target
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return

  if (!previewMode.value && modifier && ['z', 'y'].includes(event.key.toLowerCase())) {
    event.preventDefault()
    restore(event.shiftKey || event.key.toLowerCase() === 'y')
    return
  }
  if(!previewMode.value && event.key==='F2' && selectedId.value){
    event.preventDefault()
    libraryPanel.value?.rename(selectedId.value)
    return
  }
  if (target instanceof HTMLElement && target.closest('.bindings,.timeline,.asset-picker')) return
  if (modifier && !event.shiftKey && !event.altKey && key==='a' && layerShortcutAllowed(target)){
    event.preventDefault()
    setSelection(page.value.elements.map(el=>el.id))
    return
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && selectedElement.value && !previewMode.value) {
    event.preventDefault()
    deleteSelected()
  } else if (modifier && !event.shiftKey && !event.altKey && key === 'd' && selectedElement.value && layerShortcutAllowed(target)) {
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
  if(fileMenu.value?.open && event.target instanceof Node && !fileMenu.value.contains(event.target))closeFileMenu()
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
  if (presentation) return
  if (fileDirty.value || fileBusy.value) {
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
  window.addEventListener('pointerdown', beginGesture, true)
  window.addEventListener('pointerup', endGesture, true)
  window.addEventListener('pointercancel', endGesture, true)
  window.addEventListener('copy', copySelection)
  window.addEventListener('cut', copySelection)
  window.addEventListener('paste', pasteSelection)
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('pointerdown', closeShareOnOutsideClick)
  window.addEventListener('beforeunload', warnBeforeUnload)
})

onBeforeUnmount(() => {
  stopMaximizeListener?.()
  clearTimeout(toastTimer)
  window.removeEventListener('pointerdown', beginGesture, true)
  window.removeEventListener('pointerup', endGesture, true)
  window.removeEventListener('pointercancel', endGesture, true)
  window.removeEventListener('copy', copySelection)
  window.removeEventListener('cut', copySelection)
  window.removeEventListener('paste', pasteSelection)
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('pointerdown', closeShareOnOutsideClick)
  window.removeEventListener('beforeunload', warnBeforeUnload)
})
</script>

<template>
  <div class="app-shell" :class="{ 'preview-mode': previewMode }">
    <header v-if="!presentation" class="topbar" @dblclick.self="toggleWindowMaximize">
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
          {{ currentFile ? currentFile.name + (fileDirty ? ' · 有未保存更改' : ' · 已保存') : fileDirty ? '有未保存的文件更改' : saveStatusText }}
        </span>
      </div>

      <div class="topbar-actions">
        <template v-if="!previewMode">
          <details ref="fileMenu" class="file-menu"><summary class="toolbar-button">文件</summary><div class="file-commands">
            <button @click="newDocument" :disabled="fileBusy || isSaving">新建项目 <kbd>Ctrl N</kbd></button>
            <button @click="openDocument" :disabled="fileBusy || isSaving">打开项目… <kbd>Ctrl O</kbd></button>
            <button @click="saveDocument()" :disabled="fileBusy || isSaving">保存 <kbd>Ctrl S</kbd></button>
            <button @click="saveDocument(true)" :disabled="fileBusy || isSaving">另存为… <kbd>Ctrl Shift S</kbd></button>
          </div></details>
          <button class="toolbar-button" :disabled="!past.length" @click="restore(false)">撤销</button>
          <button class="toolbar-button" :disabled="!future.length" @click="restore(true)">重做</button>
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
                <img v-if="qrCode" :src="qrCode" alt="演示二维码" width="168" height="168" />
                <label>只读演示链接</label>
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


            </div>
          </div>

          <span class="toolbar-divider"></span>
          <button class="toolbar-button save-button" type="button" :disabled="fileBusy || isSaving" @click="saveDocument()">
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

    <div v-if="demoError" class="loading-overlay">演示尚未发布或无法连接</div>
    <div v-else class="workspace" :class="{ 'preview-workspace': previewMode }">
      <ComponentLibrary ref="libraryPanel" :key="documentVersion" v-if="!previewMode" :elements="page.elements" :multi="multi" :selected-id="selectedId" :library-hover="libraryHover" @rename="(id,name)=>updateElement({id,patch:{name}})" @place="placeLayers" @add="addComponent" @select="selectLayer">
        <template #pages>
          <div class="inspector-tools">
            <div class="segments"><button v-for="label in ['页面','组件']"  :data-component-drop="label === '组件' ? true : undefined" :key="label" :class="{current: tab === label}" @click="tab = label">{{ label }}</button></div>
            <select data-page-picker aria-label="当前页面" :value="page.id" @change="selectPage(($event.target as HTMLSelectElement).value)">
              <option v-for="p in project.pages" :key="p.id" :value="p.id">{{ p.id === project.startPage ? '★ ' : '' }}{{ p.name }}</option>
            </select>
            <template v-if="tab === '页面'">
              <label class="page-name-field">页面名称<input aria-label="页面名称" :value="page.name" maxlength="120" @keydown.enter="!$event.isComposing && ($event.target as HTMLInputElement).blur()" @change="renamePage" /></label>
              <div class="commands"><button @click="newPage(false)">新建</button><button @click="newPage(true)">复制</button><button :disabled="project.pages.length === 1" @click="removePage">删除</button><button :disabled="project.startPage === page.id" @click="project.startPage = page.id; markDirty()">设为起始页</button></div>
            </template>
          </div>
        </template>
        <template v-if="tab === '组件'" #library>
          <div v-if="project.components.length" class="inspector-tools"><strong>我的组件</strong>
            <div v-for="c in project.components" :key="c.id" class="component-entry">
              <RenameInput v-if="renamingComponent===c.id" :value="c.name" label="可复用组件名称" @finish="(name)=>{renamingComponent=null;c.name=name;markDirty()}" />
              <template v-else><button @click="insertComponent(c.parts)">{{c.name}}</button><button aria-label="重命名组件" title="重命名组件" @click="renamingComponent=c.id"><AppIcon name="pencil" :size="14"/></button></template>
            </div>
          </div>
        </template>
      </ComponentLibrary>
      <CanvasBoard ref="timelineBoard" v-if="!loading"
        :multi="multi" @selection="setSelection" @translate="translate" @library-hover="hoverLibrary" @create-component="makeComponent"
        :timelines="project.timelines" :key="documentVersion+':'+page.id" :project="page" @activate="navigate"
        :selected-id="selectedId"
        :preview="previewMode"
        :viewport="viewport"
        @select="selectLayer"
        @update-element="updateElement"
        @add="addComponent"
        @update:viewport="changeViewport">
        <template #timeline="{time,playing}">
          <div class="asset-picker"><select v-if="editing" aria-label="编辑动画绑定" :value="editing.key" @change="showAnimation(...(($event.target as HTMLSelectElement).value.split('/') as [string,string,string]))">
            <option v-for="entry in animations" :key="entry.key" :value="entry.key">{{ entry.source.id===page.id?page.name:layerName(page.elements.find(el=>el.id===entry.source.id)!) }} · {{entry.asset.name}}</option>
          </select><button @click="newTimeline">＋ 动画</button></div>
          <AnimationTimeline v-if="editing" :key="editing.key" :asset="editing.asset" :action="editing.a" :source="editing.source" :page="page" :time="time" :playing="playing" @audition="audition" @change="timelineChange" @reset="timelineBoard?.reset()" />
        </template>
      </CanvasBoard>
      <PropertiesPanel
        v-if="!previewMode"
        :element="selectedElement"
        :canvas="page.canvas"
        @update-element="updateElement"
        @update-canvas="updateCanvas"
        @duplicate="duplicateSelected"
        @delete="deleteSelected">
        <EventBindingsPanel :key="selectedId || page.id" :source="selectedElement || page" :page="page" :pages="project.pages" :library="project.timelines" :selection="page.elements.filter(el=>multi.includes(el.id))" @change="timelineChange" @edit="showAnimation" />
      </PropertiesPanel>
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
.component-entry{display:flex;gap:4px}.component-entry button:first-child{flex:1;min-width:0;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}.page-name-field{display:grid;gap:4px}

.file-menu{position:relative}.file-menu summary{cursor:pointer;list-style:none}.file-commands{position:absolute;top:100%;right:0;z-index:30;min-width:190px;padding:5px;background:white;border:1px solid var(--line);border-radius:8px;box-shadow:0 5px 18px #0002}
.file-commands button{display:flex;width:100%;justify-content:space-between;align-items:center;border:0;background:white;padding:7px 9px;border-radius:5px;color:inherit;font-size:12px}
.file-commands button:hover{background:#eef4fe}.file-commands kbd{font-size:10px;color:var(--text-light)}

.asset-picker{display:flex;gap:8px;padding:8px 14px;background:white;border-top:1px solid var(--line)}
.asset-picker select,.asset-picker button{max-width:80%;min-width:0;font-size:11px;padding:4px 7px;border:1px solid var(--line);border-radius:6px;background:white}

.inspector-tools {display:grid; gap:8px; padding:12px; font-size:12px;}
.inspector-tools select,.inspector-tools input,.inspector-tools button {min-width:0; border:1px solid #dedee3; border-radius:7px; background:white; padding:6px; color:inherit; font:inherit;}
.inspector-tools button:disabled {opacity:.4}
.segments,.commands {display:flex; flex-wrap:wrap; gap:4px}
.segments button {flex:1}
.segments .current {background:#e8efff;color:#1458bd}
.app-shell.preview-mode {min-width:0}
.workspace.preview-workspace {grid-template-columns:minmax(0,1fr)}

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
