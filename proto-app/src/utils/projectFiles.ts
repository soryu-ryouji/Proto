import type { Project } from '../types'

interface BrowserFile {
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<{
    write(data: string): Promise<void>
    close(): Promise<void>
    abort(): Promise<void>
  }>
}
interface Pickers {
  showOpenFilePicker?(options: object): Promise<BrowserFile[]>
  showSaveFilePicker?(options: object): Promise<BrowserFile>
}
export interface ProjectFile {
  name: string
  token?: string
  handle?: BrowserFile
}
const picker = window as Window & Pickers
const types = [
  {
    description: 'Proto 项目',
    accept: { 'application/json': ['.proto', '.json'] },
  },
]
export function suggestedName(name: string) {
  return (
    (name
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .trim()
      .replace(/[. ]+$/, '') || '未命名项目') + '.proto'
  )
}
export async function openProjectFile(): Promise<{
  file: ProjectFile
  text: string
} | null> {
  if (window.protoDesktop?.files) {
    const result = await window.protoDesktop.files.open()
    return (
      result && {
        file: { name: result.name, token: result.token },
        text: result.text,
      }
    )
  }
  if (picker.showOpenFilePicker) {
    const [handle] = await picker.showOpenFilePicker({ types, multiple: false })
    return {
      file: { name: handle.name, handle },
      text: await (await handle.getFile()).text(),
    }
  }
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.proto,.json'
    input.hidden = true
    const finish = (file: File | null) => {
      input.remove()
      resolve(file)
    }
    input.onchange = () => finish(input.files?.[0] || null)
    input.oncancel = () => finish(null)
    document.body.append(input)
    input.click()
  })
  return file && { file: { name: file.name }, text: await file.text() }
}
export async function writeProjectFile(
  project: Project,
  current: ProjectFile | null,
): Promise<ProjectFile | null> {
  const suggested = suggestedName(project.name)
  const text = JSON.stringify(project, null, 2)
  if (window.protoDesktop?.files)
    return window.protoDesktop.files.save(
      current?.token || null,
      suggested,
      text,
    )
  if (picker.showSaveFilePicker) {
    const handle =
      current?.handle ||
      (await picker.showSaveFilePicker({
        suggestedName: current?.name || suggested,
        types,
      }))
    const stream = await handle.createWritable()
    try {
      await stream.write(text)
      await stream.close()
    } catch (error) {
      await stream.abort().catch(() => {})
      throw error
    }
    return { name: handle.name, handle }
  }
  const link = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' }),
  )
  link.href = url
  link.download = current?.name || suggested
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { name: link.download }
}
