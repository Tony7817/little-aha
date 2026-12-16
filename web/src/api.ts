import { createContext, useContext } from 'react'

export type Reaction = 'easy' | 'hard' | 'irrelevant' | ''
export type Page = 'learn' | 'market' | 'me'
export type Kind = 'style' | 'content' | 'plan' | 'review'
export type Point = { title: string; main: string; detail: string; origin?: string }
export type Card = Point & {
  id: number
  topicId: number
  tier: number
  feedback: Reaction
  seenAt: number
  seenDay: string
  scene: string
  reviewOf?: number
  methodIds: string[]
}
export type Draft = {
  name: string
  domain: string
  goal: string
  interest: string
  level: string
  tier: number
}
export type Evidence = {
  score: number
  cohort: string
  task: string
  sample: number
  success: number
  days: number
  demo: boolean
}
export type Skill = {
  id: string
  name: string
  kind: Kind
  about: string
  scope: string
  method: string
  material: string
  author: string
  public: boolean
  sample: Point
  evidence?: Evidence
  applied: number
  interval: number
  source?: string
  mine?: boolean
}
export type Topic = Draft & {
  id: number
  paused: boolean
  preference: string
  material: string
  shift: number
  avoid: string[]
  latest: Reaction
  daily: number
  total: number
  today: number
  methods: Skill[]
}
export type Account = { name: string; id: number }
export type State = {
  card: Card | null
  topics: Topic[]
  day: string
  waiting: boolean
  today: number
  total: number
  model: { enabled: boolean; model: string; effort: string }
  user: Account & { focus: number; reminder: string }
  accounts: Account[]
}
export type Message = { role: 'user' | 'assistant'; text: string; origin?: string }
export const blankDraft = (): Draft => ({ name: '', goal: '', interest: '', level: '', domain: '', tier: 2 })
export const kindLabels: Record<Kind, string> = {
  content: '选学内容',
  style: '讲解方式',
  plan: '学习计划',
  review: '复习安排',
}
export const reactions: Record<Exclude<Reaction, ''>, string> = {
  easy: '太简单',
  hard: '太困难',
  irrelevant: '不相关',
}
export const levels = ['', '刚开始', '有点基础', '日常应用', '进阶', '熟练']
export const matches = (s: Skill, t: Topic) =>
  s.scope === '通用' || s.scope === t.domain || s.scope.toLowerCase() === t.name.toLowerCase()
export const quota = (t: Topic) => t.daily || t.methods.find((s) => s.kind === 'plan')?.interval || 0

export function message(err: unknown) {
  return err instanceof Error && !/failed to fetch|NetworkError|Load failed/i.test(err.message)
    ? err.message
    : '连接中断了，请检查本地服务后重试。'
}
export async function request(path: string, body?: unknown, method?: string, signal?: AbortSignal) {
  const res = await fetch('/api/' + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    signal,
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json' },
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw Error(data.error || '暂时无法完成，请稍后重试。')
  }
  return res
}
export async function api<T = State>(path: string, body?: unknown, method?: string): Promise<T> {
  return (await request(path, body, method)).json()
}
export async function streamReply(
  card: number,
  question: string,
  onText: (str: string) => void,
  signal: AbortSignal,
) {
  const res = await request('cards/' + card + '/messages', { question }, 'POST', signal)
  const reader = res.body!.getReader(),
    decoder = new TextDecoder()
  let carry = '',
    answer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    carry += decoder.decode(value, { stream: true })
    const lines = carry.split('\n')
    carry = lines.pop()!
    for (const line of lines.filter(Boolean)) {
      const data = JSON.parse(line)
      if (data.error) throw Error(data.error)
      if (data.delta) {
        answer += data.delta
        onText(answer)
      }
      if (data.done) return { answer, remembered: Boolean(data.remembered), origin: String(data.origin) }
    }
  }
  throw Error('连接中断，可以再试一次。')
}
export interface AppContext {
  state: State
  setState: (s: State) => void
  notify: (text: string) => void
  goto: (p: Page) => void
  update: (path: string, body?: unknown, method?: string) => Promise<State>
  refresh: () => Promise<void>
}
export const App = createContext<AppContext>(null!)
export const useApp = () => useContext(App)
