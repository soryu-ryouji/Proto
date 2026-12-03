import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const serverRoot = path.resolve(appRoot, '..', 'proto-server')
const output = path.join(serverRoot, 'bin', process.platform === 'win32' ? 'proto-server.exe' : 'proto-server')

mkdirSync(path.dirname(output), { recursive: true })

const result = spawnSync('go', ['build', '-o', output, '.'], {
  cwd: serverRoot,
  stdio: 'inherit',
})

if (result.error) {
  console.error('无法执行 Go 编译器，请确认已安装 Go 并加入 PATH。')
  process.exit(1)
}

process.exit(result.status ?? 1)
