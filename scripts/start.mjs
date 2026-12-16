import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as pause } from 'node:timers/promises'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
if (existsSync('.env')) process.loadEnvFile('.env')
const token = randomBytes(32).toString('hex')
const agentPort = process.env.AGENT_PORT || '8788'
const port = process.env.PORT || '8787'
if (!/^\d+$/.test(agentPort) || !/^\d+$/.test(port) || port === agentPort)
  throw new Error('请设置不同的本地端口')
const children = new Set()
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
  setTimeout(() => {
    for (const child of children) child.kill('SIGKILL')
  }, 4000).unref()
}
function start(bin, args, env) {
  const child = spawn(bin, args, {
    stdio: 'inherit',
    env: { ...env, AGENT_TOKEN: token, AGENT_PORT: agentPort, PORT: port },
  })
  children.add(child)
  child.on('error', () => {
    console.error('启动失败，请先执行 npm run build')
    stop(1)
  })
  child.on('exit', (code) => {
    children.delete(child)
    if (!stopping) stop(code ?? 1)
  })
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(0))
start(process.execPath, ['agent/dist/server.js'], process.env)
for (let i = 0; !stopping; i++) {
  if (i > 100) {
    console.error('LangGraph 启动超时')
    stop(1)
    break
  }
  await pause(100)
  try {
    const res = await fetch('http://127.0.0.1:' + agentPort + '/health', {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(800),
    })
    if (!res.ok || !(await res.json()).ready) continue
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('LLM_')))
    const server = process.platform === 'win32' ? 'little-aha.exe' : 'little-aha'
    start(fileURLToPath(new URL('../.local/' + server, import.meta.url)), [], env)
    break
  } catch {}
}
