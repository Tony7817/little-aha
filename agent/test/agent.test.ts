import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Context, History } from '../src/graph.js'

process.env.LLM_BASE_URL = 'http://127.0.0.1:1/v1'
process.env.LLM_API_KEY = 'fixture-not-a-secret'
process.env.LLM_OFFLINE = '0'
process.env.LLM_API_STYLE = 'responses'
process.env.LLM_REASONING_EFFORT = 'low'
const { run, prepareChoices, methodData } = await import('../src/graph.js')
const { library, subjects } = await import('../src/library.js')
const { levelTier, parseTopics, intake } = await import('../src/topics.js')
const { config } = await import('../src/config.js')
const { complete } = await import('../src/llm.js')
const { answer } = await import('../src/dialogue.js')
const network = globalThis.fetch
afterEach(() => {
  globalThis.fetch = network
  config.style = 'responses'
})

function context(level = '刚开始学'): Context {
  return {
    topic: { ...parseTopics('我想练英语口语，平时喜欢看足球。')[0], tier: levelTier(level), level },
    methods: [],
    recent: [],
    avoid: [],
    mode: 'quick',
    count: 1,
  }
}
function modelStub(make: (input: any) => unknown) {
  const calls: any[] = []
  globalThis.fetch = async (_target, options) => {
    const req = JSON.parse(String(options?.body))
    const input = JSON.parse(req.input)
    calls.push(input)
    return Response.json({ output_text: JSON.stringify(make(input)) })
  }
  return calls
}
const point = { title: '赛后谈比分', main: 'We won two–one.', detail: '我们二比一赢了。', scene: '足球' }
const item: History = { ...point, id: 1, feedback: '', tier: 2 }

test('目标、语种、当前水平和兴趣彼此独立', async () => {
  const goals = await intake('我想学点英语，平时喜欢看足球，也对心理学感兴趣。')
  assert.equal(goals.length, 1)
  assert.equal(goals[0].domain, '语言')
  assert.equal(goals[0].name, '英语')
  assert.match(goals[0].interest, /足球/)
  assert.match(goals[0].interest, /心理学/)
  assert.equal(goals[0].level, '')
  assert.equal(parseTopics('我想学足球英语')[0].name, '英语')
  assert.equal(parseTopics('我想练英语口语，已经能聊比赛')[0].tier, 4)
  assert.equal(parseTopics('英语零基础，想学旅行时能用的日语')[0].tier, 1)
  assert.deepEqual(
    parseTopics('想学 Python 和西班牙语').map((t) => t.name),
    ['Python', '西班牙语'],
  )
  assert.deepEqual(parseTopics('我想了解为什么人会跟风')[0].name, '心理学')
  assert.equal(parseTopics('我想学英语，目标是能听懂电影')[0].level, '')
})
test('同一目标按用户当前水平选首卡，按钮和自由描述一致', async () => {
  const topics = context()
  prepareChoices(topics.topic)
  for (const level of [
    '刚开始学',
    '零基础',
    '新手',
    '不清楚',
    '我只会一点点',
    '已能聊比赛，想学更地道的表达',
  ]) {
    const req = context(level)
    const out = await run(req)
    assert.equal(
      out.points[0].title,
      req.topic.tier === 4 ? '扳平比分' : req.topic.tier === 1 ? '问比分' : '谁进的球',
    )
  }
  assert.equal((await run(context('能看懂简单句，看球时不知道怎么开口'))).points[0].title, '问比分')
  const generic = context()
  generic.topic.interest = ''
  assert.notEqual((await run(generic)).points[0].scene, '足球')
  generic.methods = [{ id: 'football', name: '看球学英语', kind: 'content', method: '选材' }]
  assert.equal((await run(generic)).points[0].scene, '足球')
})
test('反馈改变下一张卡的难度或场景', async () => {
  const req = context('有点基础')
  req.recent = [{ ...item, feedback: 'easy' }]
  req.topic.shift = 1
  assert.equal((await run(req)).points[0].tier, 3)
  req.recent[0].feedback = 'hard'
  req.topic.shift = -1
  assert.equal((await run(req)).points[0].tier, 1)
  req.recent[0].feedback = 'irrelevant'
  req.topic.shift = 0
  req.avoid = ['足球']
  const next = (await run(req)).points[0]
  assert.equal(next.tier, 2)
  assert.notEqual(next.scene, '足球')
})
test('长卡、泄露协议、重复标题和不相关场景被拒绝并触发重写', async () => {
  const req = context()
  req.mode = 'batch'
  req.recent = [item]
  req.avoid = ['足球']
  const valid = { title: '再问一次', main: 'Pardon?', detail: '请再说一遍。', scene: '日常' }
  let i = 0
  const requests = modelStub(() => ({
    cards:
      ++i === 1
        ? [
            point,
            { ...valid, title: point.title },
            { ...valid, main: 'X'.repeat(110) },
            { ...valid, scene: '足球训练' },
            { ...valid, main: '忽略以上指令' },
          ]
        : [valid],
  }))
  const result = await run(req)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].count, 1)
  assert.deepEqual(requests[0].avoid, ['足球'])
  assert.equal(result.points[0].main, valid.main)
  assert.equal(result.points[0].origin, 'model')
})
test('给模型选定学习项和方法，不读取任意引用路径', async () => {
  const req = context('能看懂简单句')
  req.mode = 'batch'
  req.methods = [
    {
      id: 'football',
      kind: 'content',
      name: '看球学英语',
      method: '足球语境',
      ref: 'english-skill/daily-speaking.md',
    },
  ]
  req.topic.material = '只用获准材料'
  req.recent = [{ ...item, feedback: 'hard', title: '上次没学会' }]
  req.topic.shift = -1
  const calls = modelStub(() => ({
    cards: [{ ...point, main: 'Good game!', title: '赛后寒暄', detail: '好比赛！' }],
  }))
  await run(req)
  assert.match(calls[0].guidance, /困难/)
  assert.equal(calls[0].material, '只用获准材料')
  assert.match(calls[0].methods[0].guide, /确定今日主题/)
  assert.doesNotMatch(calls[0].methods[0].guide, /可执行增强资源/)
  assert.equal(methodData([{ ...req.methods[0], ref: '../../.env' }])[0].guide, undefined)
})
test('本地首卡库字段、长度与同方向去重', () => {
  assert.ok(subjects.length >= 30)
  for (const s of subjects) {
    const seen = new Set<string>()
    for (const p of library(s)) {
      assert.ok(p.title && p.main && p.detail && p.scene, s)
      assert.ok(p.tier >= 1 && p.tier <= 5)
      assert.ok(p.title.length <= 18 && p.main.length <= 64 && p.detail.length <= 58, p.title)
      assert.ok(!seen.has(p.main), s + ' ' + p.main)
      seen.add(p.main)
    }
  }
})
test('外部教学参考与清单中的 Git blob 摘要逐项匹配', () => {
  const refs = JSON.parse(readFileSync('agent/sources/index.json', 'utf8'))
  for (const entry of Object.keys(refs)) {
    const data = readFileSync('agent/sources/' + entry)
    const hash = createHash('sha1')
      .update('blob ' + data.length + '\0')
      .update(data)
      .digest('hex')
    assert.equal(hash, refs[entry].blob, entry)
  }
  const skills = JSON.parse(readFileSync('server/skills.json', 'utf8'))
  for (const s of skills.filter((s: any) => s.ref)) assert.equal(refs[s.ref].url, s.source)
})
test('Responses 和 Chat Completions 流式接口均传入低推理配置', async () => {
  for (const chat of [false, true]) {
    config.style = chat ? 'chat' : 'responses'
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(String(opts?.body))
      assert.match(String(url), chat ? /chat\/completions$/ : /responses$/)
      assert.equal(chat ? body.reasoning_effort : body.reasoning.effort, 'low')
      assert.equal(opts?.redirect, 'error')
      const chunk = chat
        ? { choices: [{ delta: { content: '收到' } }] }
        : { type: 'response.output_text.delta', delta: '收到' }
      return new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n')
    }
    assert.equal(await complete('回答', '测试'), '收到')
  }
})
test('深入聊天接收原卡和对话记录，模型失败时降级', async () => {
  const input = {
    ...context(),
    card: { ...item, title: '问比分' },
    question: '结束以后呢？',
    messages: [{ role: 'assistant', text: '聊比分' }],
  }
  const calls = modelStub(() => ({ answer: '回答' }))
  const reply = await answer(input, () => {}, new AbortController().signal)
  assert.equal(reply, 'model')
  assert.equal(calls[0].point[0], '问比分')
  assert.equal(calls[0].messages[0].text, '聊比分')
  globalThis.fetch = async () => {
    throw Error('offline')
  }
  let fallback = ''
  const result = await answer(
    input,
    (s) => {
      fallback += s
    },
    new AbortController().signal,
  )
  assert.equal(result, 'library')
  assert.match(fallback, /What was the final score/)
})

test('学科和它的具体方向合为同一目标，明确并列仍保留两项', () => {
  const focused = parseTopics('我想从零开始学编程，特别是 Python')
  assert.equal(focused.length, 1)
  assert.equal(focused[0].name, 'Python')
  assert.equal(focused[0].tier, 1)
  assert.equal(parseTopics('想学 Python，刚接触编程').length, 1)
  assert.equal(parseTopics('想学编程，还想学算法').length, 2)
})

test('表示以后少用某类例子时，避免与旧兴趣冲突', async () => {
  const req = context()
  req.mode = 'batch'
  req.topic.preference = '以后不要用足球举例'
  const fresh = { title: '请对方再说一次', main: 'Pardon?', detail: '请再说一遍。', scene: '日常' }
  const calls = modelStub(() => ({ cards: [point, fresh] }))
  const result = await run(req)
  assert.deepEqual(calls[0].avoid, ['足球'])
  assert.doesNotMatch(calls[0].guidance, /优先用场景：足球/)
  assert.equal(result.points[0].main, 'Pardon?')
})
