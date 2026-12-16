import { useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, RotateCw, Check } from 'lucide-react'
import { type Draft, api, useApp } from './api'
import { Badge, Brand, ErrorNote, Marker, Spinner, useTask } from './ui'

const samples = [
  [
    ['英语', '英语口语', '想练英语口语，平时喜欢看足球。'],
    ['Python', 'Python', '想学 Python，希望用它解决工作中的小问题。'],
    ['心理学', '心理学', '想了解生活里的心理学，比如为什么人会跟风。'],
    ['动漫绘画', '动漫绘画', '我想学画动漫人物，尤其是脸和眼睛。'],
    ['乐理', '乐理入门', '想学乐理，平时喜欢听流行音乐。'],
  ],
  [
    ['西班牙语', '西班牙语', '想去旅行，想学西班牙语。'],
    ['算法', '算法', '想学算法，弄明白二分查找。'],
    ['摄影', '摄影', '想学摄影，喜欢拍街头的人和风景。'],
    ['钢琴', '钢琴', '我想学钢琴，喜欢电影配乐。'],
    ['日语', '日语', '想学旅行时能用的日语。'],
  ],
  [
    ['科学', '天文', '想了解天文，喜欢观察星空。'],
    ['写作', '写作', '我想学写作，让文字更有画面感。'],
    ['生活', '手冲咖啡', '想学习手冲咖啡。'],
    ['计算机', '计算机网络', '想学习计算机网络的基本原理。'],
    ['经济学', '经济学', '想学经济学，了解生活里的选择。'],
  ],
]
export function levelHints(t: Draft) {
  if (t.name === '英语' && /足球|看球|比赛/.test(t.interest + t.goal))
    return ['刚开始学', '能看懂简单句，看球时不知道怎么开口', '已经能聊比赛，想说得更地道']
  switch (t.domain) {
    case '语言':
      return ['零基础', '能看懂简单句，开口有点难', '日常交流没问题']
    case '计算机':
      return ['完全没学过', '能看懂简单的代码', '可以独立做项目']
    case '艺术':
      return ['刚开始学', '偶尔自己练习，有一点基础', '熟练掌握了基础技法']
    case '音乐':
      return ['零基础', '学过一点乐理', '能熟练读谱']
    default:
      return ['刚开始接触', '有一点基础', '比较熟练，想进阶']
  }
}
export function Onboard({ accounts }: { accounts: () => void }) {
  const { state, update } = useApp()
  const [text, setText] = useState(''),
    [level, setLevel] = useState(''),
    [items, setItems] = useState<Draft[]>([])
  const [batch, setBatch] = useState(0),
    [composing, setComposing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const { error, run, busy, setError } = useTask()
  const subject = items[0],
    step2 = Boolean(subject)
  const input = step2 ? level : text
  function choose(val: string) {
    if (step2) setLevel(val)
    else setText(val)
    setError('')
    ref.current?.focus({ preventScroll: true })
  }
  function submit(value = input) {
    if (!value.trim() || busy) return
    run(async () => {
      let drafts = items
      if (!step2) {
        const result = await api<{ items: Draft[] }>('intake', { text: value, mode: 'onboard' })
        if (!result.items?.length) throw Error('给我一个想学的方向就好，比如「日语」或「摄影」。')
        drafts = result.items
        if (!drafts[0].level) {
          setItems(drafts)
          setLevel('')
          return
        }
      } else drafts = [{ ...subject, level: value }, ...items.slice(1)]
      await update('topics', { items: drafts, mode: 'onboard' })
    })
  }
  return (
    <div className="onboard screen">
      <header className="top">
        <Brand />
        {state.accounts.length > 1 ? (
          <button className="account-switch" onClick={accounts}>
            {state.user.name} · 切换
          </button>
        ) : (
          <div className="steps" aria-label={'第 ' + (step2 ? 2 : 1) + ' 步，共 2 步'}>
            <b>{step2 ? '02' : '01'}</b>
            <i />
            <i className={step2 ? 'done' : ''} />
            <span>02</span>
          </div>
        )}
      </header>
      <main className="welcome">
        <div className="welcome-inner">
          <div className="hero-illustration">
            <img src="/star.png" alt="戴眼镜的小星星正在读书" fetchPriority="high" />
          </div>
          <div key={String(step2)} className="enter">
            <h1 aria-label={step2 ? '你的' + subject.name + '水平怎么样？' : '最近想学点什么？'}>
              {step2 ? (
                <>
                  你的<Marker>{subject.name}</Marker>水平怎么样？
                </>
              ) : (
                <>
                  最近想<Marker>学点什么</Marker>？
                </>
              )}
            </h1>
            <p className="welcome-lead">
              {step2
                ? items.length > 1
                  ? '先从' + subject.name + '开始。其他 ' + (items.length - 1) + ' 项等学到时再聊。'
                  : '说说你现在能做到什么，我会从合适的难度开始。'
                : '告诉我你的目标和兴趣，我来准备每天的学习卡片。'}
            </p>
            <form
              className="compose"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <textarea
                aria-label={step2 ? '当前水平' : '目标和兴趣'}
                value={input}
                ref={ref}
                maxLength={step2 ? 120 : 500}
                placeholder={
                  step2 ? '比如：' + levelHints(subject)[1] + '…' : '比如，我想练英语口语，平时喜欢看足球…'
                }
                onChange={(e) => {
                  ;(step2 ? setLevel : setText)(e.target.value)
                  setError('')
                }}
                disabled={busy}
                onCompositionStart={() => setComposing(true)}
                onCompositionEnd={() => setComposing(false)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !composing &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault()
                    submit()
                  }
                }}
              />
              <div className="compose-bar">
                {step2 ? (
                  <button
                    className="back-btn"
                    type="button"
                    onClick={() => {
                      setItems([])
                      setError('')
                    }}
                    disabled={busy}
                  >
                    <ArrowLeft size={16} />
                    上一步
                  </button>
                ) : (
                  <span className="enter-tip">
                    <kbd>↵</kbd> 回车继续
                  </span>
                )}
                <button className="primary next-btn" type="submit" disabled={busy || !input.trim()}>
                  {busy ? (
                    <>
                      <Spinner />
                      {step2 ? '准备首卡' : '正在整理'}
                    </>
                  ) : (
                    <>
                      {step2 ? '开始学习' : '继续'}
                      <ArrowRight size={19} />
                    </>
                  )}
                </button>
              </div>
            </form>
            <ErrorNote error={error} />
            {step2 ? (
              <div className="level-picks">
                {levelHints(subject).map((s) => (
                  <button
                    key={s}
                    disabled={busy}
                    className={'chip ' + (s === level ? 'selected' : '')}
                    onClick={() => choose(s)}
                  >
                    {s === level && <Check size={15} />}
                    {s}
                  </button>
                ))}
                <button className="text-muted" onClick={() => submit('不清楚')} disabled={busy}>
                  不太确定，先试试看
                </button>
              </div>
            ) : (
              <div className="suggestions">
                <div className="suggest-head">
                  <span>试试这些方向</span>
                  <button disabled={busy} onClick={() => setBatch((batch + 1) % samples.length)}>
                    <RotateCw size={14} />
                    换一批
                  </button>
                </div>
                <div className="picks">
                  {samples[batch].map(([name, label, value]) => (
                    <button
                      className={'chip ' + (text === value ? 'selected' : '')}
                      disabled={busy}
                      key={name}
                      onClick={() => choose(value)}
                    >
                      <Badge name={name} size={17} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
