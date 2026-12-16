import { useEffect, useRef, useState } from 'react'
import {
  ChevronsDown,
  ChevronDown,
  MessagesSquare,
  Rabbit,
  Mountain,
  Unlink,
  Check,
  Focus,
  ArrowRight,
  RefreshCw,
} from 'lucide-react'
import { api, reactions, useApp, type Reaction, type Topic } from './api'
import { ErrorNote, Marker, Spinner, useTask } from './ui'
import { Sketch, TopicLabel } from './Sketch'
import { levelHints } from './Onboard'
import { Chat } from './Chat'

const feedbackIcons = { easy: Rabbit, hard: Mountain, irrelevant: Unlink }
const feedbackText = {
  easy: '下一张会增加一点挑战',
  hard: '接下来会拆得更简单',
  irrelevant: '会避开这个题材，回到你的目标',
}
const seen = new Map<number, Promise<unknown>>()
function ensureSeen(id: number) {
  if (!seen.has(id)) {
    seen.set(
      id,
      api('cards/' + id + '/seen', {}).catch((err) => {
        seen.delete(id)
        throw err
      }),
    )
    if (seen.size > 80) seen.delete(seen.keys().next().value!)
  }
  return seen.get(id)!
}
function StartTopic({ topic: t, id }: { topic: Topic; id: number }) {
  const { update } = useApp()
  const [level, set] = useState('')
  const { busy, error, run } = useTask()
  function submit(value: string) {
    run(() => update('topics/' + t.id, { level: value.trim() || '不清楚', startCard: id }, 'PATCH'))
  }
  return (
    <main className="welcome follow-up">
      <div className="welcome-inner enter">
        <div className="hero-illustration">
          <img src="/star.png" alt="" />
        </div>
        <h1>
          你的<Marker>{t.name}</Marker>水平怎么样？
        </h1>
        <p className="welcome-lead">轮到{t.name}了。说说你现在能做到什么。</p>
        <form
          className="compose"
          onSubmit={(e) => {
            e.preventDefault()
            submit(level)
          }}
        >
          <textarea
            aria-label="这一项的水平"
            value={level}
            maxLength={120}
            placeholder={'比如，' + levelHints(t)[1]}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault()
                submit(level)
              }
            }}
          />
          <div className="compose-bar">
            <button type="button" disabled={busy} className="text-muted" onClick={() => submit('不清楚')}>
              不确定，先试试
            </button>
            <button type="submit" className="primary next-btn" disabled={busy}>
              {busy ? <Spinner /> : <ArrowRight size={18} />}开始学习
            </button>
          </div>
        </form>
        <ErrorNote error={error} />
      </div>
    </main>
  )
}
export function Learn() {
  const { state, update, notify, goto, refresh } = useApp()
  const { card, topics, user } = state
  const topic = topics.find((t) => t.id === card?.topicId)
  const [chat, setChat] = useState(false),
    [activity, setActivity] = useState('')
  const { run, busy, error } = useTask()
  const wheelAt = useRef(0),
    wheelSum = useRef(0)
  const touch = useRef<[number, number] | null>(null)
  const id = card?.id
  const ask = !!(card && !card.seenAt && topic && !topic.level && !topic.total && topics.length > 1)
  useEffect(() => {
    if (!id || card?.seenAt || ask) return
    let stopped = false,
      timer: number | undefined
    const mark = () => {
      clearTimeout(timer)
      if (document.visibilityState !== 'visible') return
      timer = window.setTimeout(async () => {
        try {
          await ensureSeen(id)
          if (!stopped) await refresh()
        } catch {
          if (!stopped) notify('浏览记录还未保存，请检查连接')
        }
      }, 240)
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', mark)
    }
  }, [id, card?.seenAt, ask])
  function next() {
    if (!id || busy || chat) return
    setActivity('next')
    void run(async () => {
      await ensureSeen(id)
      await update('next', { from: id })
    })
  }
  function feedback(value: Exclude<Reaction, ''>) {
    if (!card || !topic || busy) return
    setActivity('feedback')
    void run(async () => {
      const nextValue = card.feedback === value ? '' : value
      await ensureSeen(card.id)
      await update('cards/' + card.id + '/feedback', { value: nextValue })
      notify(nextValue ? topic.name + ' · ' + feedbackText[nextValue] : '已撤销这张卡的反馈')
    })
  }
  useEffect(() => {
    if (chat || ask) return
    function handleKey(e: KeyboardEvent) {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
      if (
        ['ArrowDown', 'PageDown'].includes(e.key) ||
        (e.key === ' ' && document.activeElement === document.body)
      ) {
        e.preventDefault()
        next()
      }
    }
    function wheel(e: WheelEvent) {
      if (document.querySelector('dialog[open]') || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || e.ctrlKey)
        return
      const now = performance.now(),
        gap = now - wheelAt.current
      wheelAt.current = now
      if (e.deltaY < 0) {
        wheelSum.current = 0
        return
      }
      if (gap > 160) wheelSum.current = 0
      wheelSum.current += e.deltaY * (e.deltaMode ? 26 : 1)
      if (wheelSum.current >= 48) {
        wheelSum.current = -1e6
        next()
      }
    }
    window.addEventListener('keydown', handleKey)
    window.addEventListener('wheel', wheel, { passive: true })
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('wheel', wheel)
    }
  })
  if (ask && card && topic) return <StartTopic topic={topic} id={card.id} />
  if (!card || !topic) {
    const waiting = topics.some((t) => !t.paused)
    return (
      <main className="empty fill">
        <img src="/star.png" width="164" alt="" />
        <h2>{waiting ? '这项内容还在准备中' : '学习项都暂停了'}</h2>
        <p>
          {waiting
            ? state.model.enabled
              ? '暂时没有找到合适的卡片，稍后再试，或调整你的目标。'
              : '当前使用本地卡库，可以换个学习项，或连接模型后再试。'
            : '可以恢复之前的目标，也可以添加想学的新内容。'}
        </p>
        <ErrorNote error={error} />
        <div className="row">
          {waiting && (
            <button className="secondary" disabled={busy} onClick={() => run(refresh)}>
              {busy ? <Spinner /> : <RefreshCw size={17} />}重新获取
            </button>
          )}
          <button className="primary" onClick={() => goto('me')}>
            管理学习项
            <ArrowRight size={18} />
          </button>
        </div>
      </main>
    )
  }
  const isCode = topic.domain === '计算机' && /[=()[\]{}]|select|where|order by/i.test(card.main)
  const width = Array.from(card.main).reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : 0.56), 0)
  const fontSize = width > 30 ? 'small' : width > 17 ? 'medium' : width > 12 ? 'regular' : 'large'
  return (
    <main
      className="learn"
      onTouchStart={(e) => {
        touch.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null
      }}
      onTouchEnd={(e) => {
        if (!touch.current) return
        const dx = e.changedTouches[0].clientX - touch.current[0],
          dy = touch.current[1] - e.changedTouches[0].clientY
        touch.current = null
        if (dy > 58 && dy > Math.abs(dx) * 1.5 && !document.querySelector('dialog[open]')) next()
      }}
    >
      {user.focus !== 0 && (
        <button
          className="focus-note"
          disabled={busy}
          onClick={() => run(() => update('focus', { topicId: 0 }))}
        >
          <Focus size={15} />
          正在专注{topic.name}
          <span>退出专注</span>
        </button>
      )}
      <article
        className={
          'lesson-card flip-in' + (width + card.detail.length > 38 || card.title.length > 12 ? ' dense' : '')
        }
        key={card.id}
        aria-label="当前知识卡"
      >
        <div className="card-top">
          <TopicLabel topic={topic} />
          <span>{card.reviewOf ? '复习卡' : topic.domain === topic.name ? '知识卡' : topic.domain}</span>
        </div>
        <div className="lesson-content">
          <Sketch card={card} topic={topic} />
          <h2>
            <Marker>{card.title}</Marker>
          </h2>
          <div className={'lesson-main ' + fontSize + (isCode ? ' code' : '')}>{card.main}</div>
          <p>{card.detail}</p>
        </div>
        <div className="deepen">
          <button className="primary deep-btn" disabled={busy} onClick={() => setChat(true)}>
            <MessagesSquare size={20} />
            深入了解
          </button>
        </div>
        <div className="feedback" aria-label="这张卡适合你吗？">
          {(Object.keys(reactions) as Exclude<Reaction, ''>[]).map((k) => {
            const selected = card.feedback === k,
              Icon = selected ? Check : feedbackIcons[k]
            return (
              <button
                className="reaction"
                key={k}
                aria-pressed={selected}
                onClick={() => feedback(k)}
                disabled={busy}
              >
                <Icon size={17} />
                {reactions[k]}
              </button>
            )
          })}
        </div>
      </article>
      <ErrorNote error={error} />
      <button className="advance" onClick={next} disabled={busy} aria-label="下一张">
        {busy && activity === 'next' ? (
          <>
            <Spinner size={16} />
            正在准备下一张…
          </>
        ) : (
          <>
            <span className="wheel-hint">
              向下滚动或按{' '}
              <kbd>
                <ChevronDown size={13} />
              </kbd>{' '}
              继续
            </span>
            <span className="swipe-hint">上滑或点此继续</span>
            <ChevronsDown size={17} />
          </>
        )}
      </button>
      {chat && <Chat card={card} close={() => setChat(false)} />}
    </main>
  )
}
