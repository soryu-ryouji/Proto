import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') {
  throw new Error('绿色安装目录构建目前仅支持 Windows。')
}

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = path.resolve(appRoot, '..')
const nodeRequire = createRequire(import.meta.url)
const { rcedit } = nodeRequire('rcedit')
const electronExecutable = nodeRequire('electron')
const electronRuntime = path.dirname(electronExecutable)
const webDist = path.join(appRoot, 'dist')
const iconPath = path.join(appRoot, 'build', 'icon.ico')
const serverBinary = path.join(repositoryRoot, 'proto-server', 'bin', 'proto-server.exe')
const releaseRoot = path.join(appRoot, 'release')
const output = path.join(releaseRoot, 'win-unpacked')

for (const requiredPath of [
  path.join(electronRuntime, 'electron.exe'),
  path.join(webDist, 'index.html'),
  path.join(webDist, 'icon.png'),
  iconPath,
  serverBinary,
  path.join(appRoot, 'electron', 'main.cjs'),
  path.join(appRoot, 'electron', 'preload.cjs'),
]) {
  if (!existsSync(requiredPath)) {
    throw new Error(`缺少构建输入：${requiredPath}`)
  }
}

if (path.dirname(output) !== releaseRoot || path.basename(output) !== 'win-unpacked') {
  throw new Error(`拒绝清理非预期构建目录：${output}`)
}
if (existsSync(output) && lstatSync(output).isSymbolicLink()) {
  throw new Error(`构建目录不能是符号链接：${output}`)
}

rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
cpSync(electronRuntime, output, { recursive: true })
renameSync(path.join(output, 'electron.exe'), path.join(output, 'Proto.exe'))

const resources = path.join(output, 'resources')
const bundledApp = path.join(resources, 'app')
mkdirSync(bundledApp, { recursive: true })
cpSync(path.join(appRoot, 'electron'), path.join(bundledApp, 'electron'), { recursive: true })

const packageJson = JSON.parse(readFileSync(path.join(appRoot, 'package.json'), 'utf8'))
writeFileSync(path.join(bundledApp, 'package.json'), JSON.stringify({
  name: packageJson.name,
  productName: 'Proto',
  version: packageJson.version,
  private: true,
  main: 'electron/main.cjs',
}, null, 2))

await rcedit(path.join(output, 'Proto.exe'), {
  icon: iconPath,
  'version-string': {
    CompanyName: 'Ryouji',
    FileDescription: 'Proto 产品原型设计工具',
    ProductName: 'Proto',
  },
  'file-version': `${packageJson.version}.0`,
  'product-version': `${packageJson.version}.0`,
})

mkdirSync(path.join(resources, 'server'), { recursive: true })
copyFileSync(serverBinary, path.join(resources, 'server', 'proto-server.exe'))
cpSync(webDist, path.join(resources, 'web'), { recursive: true })

console.log(`桌面绿色版已生成：${output}`)
