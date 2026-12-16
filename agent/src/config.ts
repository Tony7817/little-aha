import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'

if (existsSync('.env')) process.loadEnvFile('.env')

const localProxy = 'http://127.0.0.1:8317/v1'
const base = (process.env.LLM_BASE_URL?.trim() || localProxy).replace(/\/+$/, '')
function keyFor(url: string) {
  if (process.env.LLM_API_KEY?.trim()) return process.env.LLM_API_KEY.trim()
  if (url !== localProxy || process.env.LLM_OFFLINE === '1') return ''
  try {
    const path = join(homedir(), '.config/cliproxyapi/config.yaml')
    const key = parse(readFileSync(path, 'utf8')).access?.['api-keys']?.[0]
    return typeof key === 'string' ? key : ''
  } catch {
    return ''
  }
}
export const config = {
  base,
  key: keyFor(base),
  model: process.env.LLM_MODEL || 'gpt-6.3-astra',
  effort: process.env.LLM_REASONING_EFFORT ?? 'low',
  style: process.env.LLM_API_STYLE === 'chat' ? 'chat' : 'responses',
  offline: process.env.LLM_OFFLINE === '1',
}
export const enabled = !!config.key && !config.offline
