import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { enabled, config } from './config.js'
import { answer } from './dialogue.js'
import { run, prepareChoices, type Context } from './graph.js'
import { intake, levelTier, parseTopics, type Draft } from './topics.js'

const token = process.env.AGENT_TOKEN
if (!token) throw new Error('Use npm start to start both processes')
const expected = Buffer.from('Bearer ' + token)
const server = createServer(async (req, res) => {
  const auth = Buffer.from(req.headers.authorization ?? '')
  if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    res.writeHead(403).end()
    return
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  const send = (data: unknown) => res.end(JSON.stringify(data))
  const write = (data: unknown) => res.write(JSON.stringify(data) + '\n')
  try {
    if (req.url === '/health')
      return void send({
        ready: true,
        enabled,
        model: enabled ? config.model : '',
        effort: enabled ? config.effort : '',
      })
    if (req.method !== 'POST') {
      res.writeHead(405).end()
      return
    }
    let text = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      text += chunk
      if (text.length > 1_000_000) {
        res.writeHead(413).end()
        return
      }
    }
    const payload = JSON.parse(text)
    switch (req.url) {
      case '/intake': {
        const items = await intake(payload.text, payload.items ?? [], payload.mode)
        if (payload.mode === 'onboard' && items[0] && !items[0].level) prepareChoices(items[0])
        send({ items })
        break
      }
      case '/calibrate': {
        const items = payload.items.map((t: Draft) => {
          const subject = parseTopics(t.name || t.goal)[0]
          return {
            ...t,
            name: subject?.name || t.name || t.goal.slice(0, 18),
            domain: subject?.domain || t.domain || '其他',
            tier: levelTier(t.level || ''),
          }
        })
        send({ items })
        break
      }
      case '/generate': {
        const input: Context = {
          ...payload,
          methods: payload.methods ?? [],
          recent: payload.recent ?? [],
          avoid: payload.avoid ?? [],
          count: Math.min(5, Math.max(1, payload.count || 1)),
        }
        const cancel = new AbortController()
        res.on('close', () => {
          if (!res.writableFinished) cancel.abort()
        })
        send(await run(input, cancel.signal))
        break
      }
      case '/chat': {
        const cancel = new AbortController()
        res.on('close', () => cancel.abort())
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
        res.flushHeaders()
        const origin = await answer(
          { ...payload, methods: payload.methods ?? [], messages: payload.messages ?? [] },
          (s) => write({ delta: s }),
          cancel.signal,
        )
        write({ done: true, origin })
        res.end()
        break
      }
      default:
        res.writeHead(404).end()
    }
  } catch (err) {
    if (res.destroyed) return
    console.warn('[agent] request failed', err instanceof Error ? err.name : 'unknown')
    if (res.headersSent) {
      if (!res.destroyed) {
        write({ error: '对话中断，请重试' })
        res.end()
      }
    } else {
      res.statusCode = 500
      send({ error: '暂时无法生成，请重试' })
    }
  }
})
server.listen(Number(process.env.AGENT_PORT || 8788), '127.0.0.1', () => {
  console.log('LangGraph · ' + (enabled ? config.model + ' ' + config.effort : '本地卡库模式'))
})
