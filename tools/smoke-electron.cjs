const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const { registerProjectFiles } = require('../proto-app/electron/project-files.cjs')
const path = require('node:path')

app.disableHardwareAcceleration()

const targetUrl = process.env.PROTO_TEST_URL || 'http://127.0.0.1:3210'
const imageDir=process.env.PROTO_TEST_OUTPUT || path.resolve(__dirname,'../docs/images')
const screenshotPath = path.join(imageDir,'editor.png')
const anchorScreenshotPath = path.join(imageDir,'anchors.png')
const reportPath = path.join(process.env.PROTO_TEST_OUTPUT || __dirname,'smoke-result.json')
let window

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitFor(page, expression, timeout = 10000) {
  await page.executeJavaScript(`(async () => {
    const deadline = Date.now() + ${timeout}
    while (!(${expression})) {
      if (Date.now() > deadline) throw new Error(${JSON.stringify(`等待条件超时：${expression}`)})
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  })()`)
}

async function run() {
  fs.mkdirSync(path.dirname(screenshotPath), { recursive: true })
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'proto-file-test-'))
  const savedPath=path.join(folder,'项目.proto')
  const copyPath=path.join(folder,'副本.proto')
  const saveChoices=[savedPath,copyPath]
  const openChoices=[savedPath,copyPath]
  const dialogs={
    showSaveDialog:async()=>({filePath:saveChoices.shift()}),
    showOpenDialog:async()=>({filePaths:[openChoices.shift()]}),
  }
  registerProjectFiles(ipcMain, dialogs, ()=>window, new URL(targetUrl).origin)
  ipcMain.handle('proto:window-is-maximized',()=>false)
  window = new BrowserWindow({
    width: 1440,
    height: 900,
    show: true,
    backgroundColor: '#f2f4f7',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload:path.resolve(__dirname,'../proto-app/electron/preload.cjs'),
      partition: 'proto-smoke',
    },
  })

  await window.loadURL(targetUrl)
  const page = window.webContents
  await waitFor(page, `document.querySelector('.artboard') && !document.querySelector('.loading-overlay')`)
  await page.executeJavaScript('document.fonts.ready')
  await page.executeJavaScript('new Promise((resolve) => setTimeout(resolve, 400))')

  const initial = await page.executeJavaScript(`({
    title: document.title,
    componentTypes: document.querySelectorAll('.component-card').length,
    elements: document.querySelectorAll('.canvas-element').length,
  })`)
  assert(initial.title.includes('Proto'), '页面标题未加载')
  assert(initial.componentTypes === 8, '基础组件数量不正确')
  assert(initial.elements === 6, '首次示例项目未正确加载')

  let screenshotWritten = false
  let screenshotError = null
  try {
    const screenshot = await window.capturePage()
    fs.writeFileSync(screenshotPath, screenshot.toPNG())
    screenshotWritten = true
  } catch (error) {
    screenshotError = error.message || String(error)
  }

  await page.executeJavaScript(`document.querySelector('.component-card').click()`)
  await waitFor(page, `document.querySelectorAll('.canvas-element').length === ${initial.elements + 1}`)
  await page.executeJavaScript(`(() => {
    const textarea = document.querySelector('.properties-panel textarea')
    textarea.value = '自动化验证文本'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await waitFor(page, `document.querySelector('.canvas-element.selected .text-content')?.textContent === '自动化验证文本'`)

  const panelWidthBeforeModeChange = await page.executeJavaScript(`document.querySelector('.properties-scroll').clientWidth`)
  await page.executeJavaScript(`document.querySelector('[data-layout-mode="scale"]').click()`)
  await waitFor(page, `document.querySelector('[data-layout-mode="scale"]').classList.contains('active')`)
  const panelWidthInScaleMode = await page.executeJavaScript(`document.querySelector('.properties-scroll').clientWidth`)
  if (panelWidthInScaleMode !== panelWidthBeforeModeChange) {
    throw new Error(`切换 Scale 时属性面板宽度发生变化：${panelWidthBeforeModeChange} -> ${panelWidthInScaleMode}`)
  }
  await page.executeJavaScript(`document.querySelector('[data-layout-mode="anchors"]').click()`)
  await waitFor(page, `document.querySelector('[data-layout-mode="anchors"]').classList.contains('active')`)
  const panelWidthAfterModeChange = await page.executeJavaScript(`document.querySelector('.properties-scroll').clientWidth`)
  if (panelWidthAfterModeChange !== panelWidthBeforeModeChange) {
    throw new Error(`切回锚点时属性面板宽度发生变化：${panelWidthBeforeModeChange} -> ${panelWidthAfterModeChange}`)
  }

  window.focus()
  await page.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const dragOrigin = await page.executeJavaScript(`(() => {
    const element = document.querySelector('.canvas-element.selected')
    const bounds = element.getBoundingClientRect()
    return {
      x: Math.round(bounds.x + bounds.width / 2),
      y: Math.round(bounds.y + bounds.height / 2),
      left: element.style.left,
      top: element.style.top,
    }
  })()`)
  page.sendInputEvent({ type: 'mouseDown', x: dragOrigin.x, y: dragOrigin.y, button: 'left', clickCount: 1 })
  page.sendInputEvent({ type: 'mouseMove', x: dragOrigin.x + 12, y: dragOrigin.y + 8, button: 'left' })
  page.sendInputEvent({ type: 'mouseMove', x: dragOrigin.x + 45, y: dragOrigin.y + 32, button: 'left' })
  page.sendInputEvent({ type: 'mouseUp', x: dragOrigin.x + 45, y: dragOrigin.y + 32, button: 'left', clickCount: 1 })
  await waitFor(page, `(() => {
    const element = document.querySelector('.canvas-element.selected')
    return element && (element.style.left !== ${JSON.stringify(dragOrigin.left)} || element.style.top !== ${JSON.stringify(dragOrigin.top)})
  })()`)

  await page.executeJavaScript(`document.querySelector('[data-anchor-preset="bottom-right"]').click()`)
  await waitFor(page, `document.querySelector('[data-anchor-preset="bottom-right"]').classList.contains('active')`)
  const anchoredPosition = await page.executeJavaScript(`(() => {
    const element = document.querySelector('.canvas-element.selected')
    return { x: parseFloat(element.style.left), y: parseFloat(element.style.top) }
  })()`)
  try {
    const anchorScreenshot = await window.capturePage()
    fs.writeFileSync(anchorScreenshotPath, anchorScreenshot.toPNG())
  } catch {
    // 主界面截图已记录错误，选中状态截图不影响功能测试。
  }
  await page.executeJavaScript(`document.querySelector('.device-switch button:nth-child(2)').click()`)
  await waitFor(page, `(() => {
    const element = document.querySelector('.canvas-element.selected')
    return document.querySelector('.canvas-size').textContent.includes('768') &&
      parseFloat(element.style.left) === ${anchoredPosition.x - 192} &&
      parseFloat(element.style.top) === ${anchoredPosition.y + 100}
  })()`)
  await page.executeJavaScript(`document.querySelector('.device-switch button:nth-child(1)').click()`)
  await waitFor(page, `(() => {
    const element = document.querySelector('.canvas-element.selected')
    return parseFloat(element.style.left) === ${anchoredPosition.x} &&
      parseFloat(element.style.top) === ${anchoredPosition.y}
  })()`)

  const anchorDrag = await page.executeJavaScript(`(() => {
    const handle = document.querySelector('[data-anchor-handle="x-both"]')
    const handleBounds = handle.getBoundingClientRect()
    const boardBounds = document.querySelector('.artboard').getBoundingClientRect()
    return {
      startX: Math.round(handleBounds.x + handleBounds.width / 2),
      y: Math.round(handleBounds.y + handleBounds.height / 2),
      targetX: Math.round(boardBounds.left + boardBounds.width * 0.75),
    }
  })()`)
  page.sendInputEvent({ type: 'mouseDown', x: anchorDrag.startX, y: anchorDrag.y, button: 'left', clickCount: 1 })
  page.sendInputEvent({ type: 'mouseMove', x: anchorDrag.startX - 30, y: anchorDrag.y, button: 'left' })
  page.sendInputEvent({ type: 'mouseMove', x: anchorDrag.targetX, y: anchorDrag.y, button: 'left' })
  page.sendInputEvent({ type: 'mouseUp', x: anchorDrag.targetX, y: anchorDrag.y, button: 'left', clickCount: 1 })
  await waitFor(page, `Math.abs(parseFloat(document.querySelector('[data-anchor-handle="x-both"]').style.left) - 720) < 1.5`)
  const customAnchorPosition = await page.executeJavaScript(`(() => {
    const element = document.querySelector('.canvas-element.selected')
    return {
      x: parseFloat(element.style.left),
      ratio: parseFloat(document.querySelector('[data-anchor-handle="x-both"]').style.left) / 960,
    }
  })()`)
  if (Math.abs(customAnchorPosition.x - anchoredPosition.x) > 0.01) {
    throw new Error('拖动锚点时元素位置发生了变化')
  }
  await page.executeJavaScript(`document.querySelector('.device-switch button:nth-child(2)').click()`)
  await waitFor(page, `Math.abs(parseFloat(document.querySelector('.canvas-element.selected').style.left) - ${anchoredPosition.x - 192 * customAnchorPosition.ratio}) < 1.5`)
  await page.executeJavaScript(`document.querySelector('.device-switch button:nth-child(1)').click()`)
  await waitFor(page, `Math.abs(parseFloat(document.querySelector('.canvas-element.selected').style.left) - ${anchoredPosition.x}) < 1.5`)

  await page.executeJavaScript(`document.querySelector('.property-actions button:first-child').click()`)
  await waitFor(page, `document.querySelectorAll('.canvas-element').length === ${initial.elements + 2}`)
  await page.executeJavaScript(`document.querySelector('.property-actions .delete-action').click()`)
  await waitFor(page, `document.querySelectorAll('.canvas-element').length === ${initial.elements + 1}`)

  await page.executeJavaScript(`document.querySelector('.preview-button').click()`)
  await waitFor(page, `document.querySelector('.preview-mode') && !document.querySelector('.library-panel') && !document.querySelector('.properties-panel')`)
  await page.executeJavaScript(`document.querySelector('.preview-button').click()`)
  await waitFor(page, `!document.querySelector('.preview-mode') && document.querySelector('.library-panel')`)

  await page.executeJavaScript(`document.querySelector('.save-button').click()`)
  await waitFor(page, `document.querySelector('.status-saved')`)

  const first=JSON.parse(fs.readFileSync(savedPath,'utf8'))
  await page.executeJavaScript("document.querySelector('.layer-item').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))")
  await page.executeJavaScript("const field=document.querySelector('[aria-label=图层名称]');field.value='命名测试';field.blur()")
  await page.executeJavaScript("document.querySelector('.save-button').click()")
  await waitFor(page,"!document.querySelector('.save-button').disabled")
  const second=JSON.parse(fs.readFileSync(savedPath,'utf8'))
  const renamed=second.pages[0].elements.find(el=>el.name==='命名测试')
  assert(renamed && renamed.text===first.pages[0].elements.find(el=>el.id===renamed.id).text,'图层名称应独立于文案保存')
  await page.executeJavaScript("document.querySelectorAll('.file-commands button')[3].click()")
  await waitFor(page,"!document.querySelector('.save-button').disabled")
  assert(fs.existsSync(copyPath),'另存为没有写出文件')
  await page.executeJavaScript("document.querySelectorAll('.file-commands button')[0].click()")
  await waitFor(page,"document.querySelectorAll('.canvas-element').length===0")
  await page.executeJavaScript("document.querySelectorAll('.file-commands button')[1].click()")
  await waitFor(page,"Array.from(document.querySelectorAll('.layer-item')).some(el=>el.textContent.includes('命名测试'))")

  const reusableFixture={...second, components:[{id:'sample-component',name:'组件模板',parts:[renamed]}]}
  fs.writeFileSync(copyPath,JSON.stringify(reusableFixture))
  await page.executeJavaScript("document.querySelectorAll('.file-commands button')[1].click()")
  await waitFor(page,"!!document.querySelector('[aria-label=重命名组件]')")
  await page.executeJavaScript("document.querySelector('[aria-label=重命名组件]').click()")
  await page.executeJavaScript("const reusableName=document.querySelector('[aria-label=可复用组件名称]');reusableName.value='导航栏';reusableName.blur()")
  await page.executeJavaScript("document.querySelector('.segments button').click()")
  await page.executeJavaScript("const pageName=document.querySelector('[aria-label=页面名称]');pageName.value='欢迎页';pageName.dispatchEvent(new Event('change',{bubbles:true}))")
  await page.executeJavaScript("document.querySelector('.save-button').click()")
  await waitFor(page,"!document.querySelector('.save-button').disabled")
  const renamedProject=JSON.parse(fs.readFileSync(copyPath,'utf8'))
  assert(renamedProject.components[0].name==='导航栏' && renamedProject.pages[0].name==='欢迎页','页面与可复用组件名称应写回打开的文件')
  assert(JSON.parse(fs.readFileSync(savedPath,'utf8')).pages[0].name!== '欢迎页','另存为后不能覆盖原项目')

  const report = {
    ok: true,
    checks: ['首次加载', '添加组件', '属性编辑', '布局模式切换宽度稳定', '画布拖动', '归一化锚点与手柄', '复制和删除', '进入和退出预览', '项目文件保存与覆盖', '独立图层名称', '页面与可复用组件重命名', '另存为、新建和重新打开'],
    screenshot: screenshotWritten ? screenshotPath : null,
    screenshotError,
  }
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
}

app.whenReady().then(run).then(
  () => app.exit(0),
  (error) => {
    fs.writeFileSync(reportPath, JSON.stringify({ ok: false, error: error.stack || String(error) }, null, 2))
    console.error(error)
    app.exit(1)
  },
)
