import { config, enabled } from './config.js'
import { jsonResult } from './llm.js'

if (!enabled) {
  console.error('未连接模型，请检查 .env 配置或本机代理。')
  process.exitCode = 1
} else {
  const start = Date.now()
  const result = await jsonResult(
    '教一个中文母语者日常英语。只用 title, main, detail 三个字段。',
    '用英语问对方几点了',
  )
  if (!result?.main) throw new Error('没有返回预期字段')
  console.log(config.model, config.effort, Date.now() - start + 'ms', result)
}
