const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

app.disableHardwareAcceleration()

const reportPath = path.resolve(__dirname, 'shell-smoke-result.json')
const screenshotPath = path.resolve(__dirname, '../docs/images/titlebar.png')
let finished = false
let stage = 'startup'
let debug = null

function writeReport(report) {
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
}

function fail(error) {
  if (finished) return
  finished = true
  writeReport({ ok: false, stage, debug, error: error.stack || String(error) })
  process.exitCode = 1
  for (const window of BrowserWindow.getAllWindows()) window.destroy()
  app.quit()
}

async function waitFor(contents, expression, timeout = 12000) {
  await contents.executeJavaScript(`(async () => {
    const deadline = Date.now() + ${timeout}
    while (!(await (${expression}))) {
      if (Date.now() > deadline) throw new Error(${JSON.stringify(`等待条件超时：${expression}`)})
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  })()`)
}

app.on('web-contents-created', (_event, contents) => {
  contents.once('did-finish-load', () => {
    ;(async () => {
      await waitFor(contents, `document.querySelector('[data-window-control="close"]') && !document.querySelector('.loading-overlay')`)
      const region = await contents.executeJavaScript(`({
        topbar: getComputedStyle(document.querySelector('.topbar')).webkitAppRegion,
        actions: getComputedStyle(document.querySelector('.topbar-actions')).webkitAppRegion,
      })`)
      if (region.topbar !== 'drag' || region.actions !== 'no-drag') {
        throw new Error(`顶栏拖动区域错误：${JSON.stringify(region)}`)
      }

      stage = 'maximizing'
      await contents.executeJavaScript(`document.querySelector('[data-window-control="maximize"]').click()`)
      await waitFor(contents, `window.protoDesktop.windowControls.isMaximized()`)
      stage = 'restoring'
      debug = await contents.executeJavaScript(`(async () => {
        document.querySelector('[data-window-control="maximize"]').click()
        await new Promise((resolve) => setTimeout(resolve, 500))
        return {
          maximized: await window.protoDesktop.windowControls.isMaximized(),
          button: document.querySelector('[data-window-control="maximize"]').outerHTML,
        }
      })()`)
      await waitFor(contents, `window.protoDesktop.windowControls.isMaximized().then((value) => !value)`)
      stage = 'closing'
      try {
        const screenshot = await BrowserWindow.fromWebContents(contents).capturePage()
        fs.writeFileSync(screenshotPath, screenshot.toPNG())
      } catch {
        // 截图不影响窗口控制测试。
      }

      writeReport({
        ok: true,
        checks: ['自绘窗口按钮可见', '顶栏拖动区域', '最大化', '还原', '点击关闭'],
      })
      await contents.executeJavaScript(`document.querySelector('[data-window-control="close"]').click()`)
    })().catch(fail)
  })
})

setTimeout(() => fail(new Error('桌面壳测试超时，关闭按钮可能未生效')), 45000)
require('../proto-app/electron/main.cjs')
