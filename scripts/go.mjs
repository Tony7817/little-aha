import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const suffix = process.platform === 'win32' ? '.exe' : ''
const local = join(root, '.local')
const bundled = join(local, 'go', 'bin', 'go' + suffix)
const go = existsSync(bundled) ? bundled : 'go' + suffix
const args = process.argv.slice(2)
mkdirSync(local, { recursive: true, mode: 0o700 })
if (args[0] === 'build' && args.length === 1) {
  args.push('-o', join(local, 'little-aha' + suffix), '.')
}
if (['build', 'test'].includes(args[0])) {
  if (process.env.CGO_ENABLED === '0') {
    console.error('SQLite 需要 CGO。请安装 C 编译器并将 CGO_ENABLED 设置为 1。')
    process.exit(1)
  }
  process.env.CGO_ENABLED = '1'
}
const result = spawnSync(go, args, { cwd: join(root, 'server'), stdio: 'inherit' })
if (result.error) {
  console.error(
    result.error.code === 'ENOENT' ? '未找到 Go，请安装 Go 1.25+ 并加入 PATH。' : result.error.message,
  )
}
process.exitCode = result.status ?? 1
