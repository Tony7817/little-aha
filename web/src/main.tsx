import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BookOpen, Compass, UserRound, Check, Plus, Layers3, RefreshCw, Bell } from 'lucide-react'
import { api, App, message, type State, type Page } from './api'
import { Brand, Spinner, Modal, ErrorNote, useTask } from './ui'
import { Onboard } from './Onboard'
import { Learn } from './Learn'
import { Market } from './Market'
import { Me } from './Me'
import './styles.css'
import './forms.css'
import './pages.css'
import './responsive.css'

const pages = [
  { key: 'learn', label: '学习', icon: BookOpen },
  { key: 'market', label: 'Skill 市场', icon: Compass },
  { key: 'me', label: '我的', icon: UserRound },
] as const
function Root() {
  const [page, setPage] = useState<Page>('learn'),
    [state, setState] = useState<State>()
  const [toast, setToast] = useState(''),
    [failed, setFailed] = useState(''),
    [switching, setSwitching] = useState(false)
  const [name, setName] = useState(''),
    [reminder, setReminder] = useState(false)
  const seq = useRef(0),
    timer = useRef<number | undefined>(undefined)
  const { run, busy, error, setError } = useTask()
  function goto(p: Page) {
    setPage(p)
    window.scrollTo(0, 0)
    if (state && p === 'me') void refresh().catch((err) => notify(message(err)))
  }
  function notify(text: string) {
    setToast(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 2600)
  }
  async function update(path: string, body?: unknown, method?: string) {
    const id = ++seq.current
    const result = await api<State>(path, body, method)
    if (seq.current === id) setState(result)
    return result
  }
  async function refresh() {
    const id = seq.current
    const result = await api('state')
    if (seq.current === id) setState(result)
  }
  function open() {
    setFailed('')
    update('state?open=1').catch((err) => setFailed(message(err)))
  }
  useEffect(() => {
    open()
  }, [])
  useEffect(() => {
    const time = state?.user.reminder,
      uid = state?.user.id
    if (!time) return
    const check = () => {
      const now = new Date()
      const stamp = now.toTimeString().slice(0, 5),
        key = 'aha-reminder-' + uid
      if (stamp === time && localStorage.getItem(key) !== now.toDateString()) {
        setReminder(true)
        localStorage.setItem(key, now.toDateString())
        if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
          try {
            new Notification('每天学亿点', { body: '今天的卡片准备好了，来学一点吧。', icon: '/favicon.svg' })
          } catch {}
        }
      }
    }
    const id = window.setInterval(check, 15000)
    check()
    return () => clearInterval(id)
  }, [state?.user.id, state?.user.reminder])
  async function switchTo(id: number) {
    run(async () => {
      await update('accounts', { id, name })
      setSwitching(false)
      setName('')
      setReminder(false)
      setPage('learn')
      window.scrollTo(0, 0)
    })
  }
  if (!state)
    return (
      <div className="splash">
        <img src="/favicon.svg" width="54" alt="" />
        {failed ? (
          <>
            <h2>暂时连不上服务</h2>
            <p>{failed}</p>
            <button className="primary" onClick={open}>
              <RefreshCw size={17} />
              重试
            </button>
          </>
        ) : (
          <>
            <span>每天学亿点</span>
            <Spinner />
          </>
        )}
      </div>
    )
  const accounts = () => {
    setSwitching(true)
    setError('')
  }
  const onboard = state.topics.length === 0
  return (
    <App.Provider value={{ state, setState, goto, notify, update, refresh }}>
      {onboard ? (
        <Onboard accounts={accounts} />
      ) : (
        <div className={'screen page-' + page}>
          <header className="top">
            <Brand />
            <div className="today">
              <Layers3 size={17} />
              今天已看 <b>{state.today}</b> 张
            </div>
          </header>
          {page === 'learn' ? (
            <Learn key={state.user.id} />
          ) : page === 'market' ? (
            <Market />
          ) : (
            <Me accounts={accounts} />
          )}
          <nav className="bottom-nav" aria-label="主导航">
            {pages.map(({ key, label, icon: Icon }) => (
              <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => goto(key)}>
                <Icon size={21} strokeWidth={page === key ? 2.4 : 2} />
                {label}
              </button>
            ))}
          </nav>
        </div>
      )}
      {switching && (
        <Modal
          title="切换学习档案"
          subtitle="仅在当前浏览器保存。每份档案的内容和进度独立。"
          onClose={() => setSwitching(false)}
        >
          <div className="stack">
            {state.accounts.map((u) => (
              <button
                key={u.id}
                className="list-item"
                disabled={busy || state.user.id === u.id}
                onClick={() => switchTo(u.id)}
              >
                <UserRound size={18} />
                <strong>{u.name}</strong>
                {u.id === state.user.id && <Check size={18} />}
              </button>
            ))}
            <label>
              新增学习档案
              <input
                value={name}
                placeholder="给新档案取个昵称"
                maxLength={24}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button disabled={!name.trim() || busy} className="primary" onClick={() => switchTo(0)}>
              {busy ? <Spinner /> : <Plus size={18} />}创建并切换
            </button>
            <ErrorNote error={error} />
          </div>
        </Modal>
      )}
      {reminder && (
        <div className="reminder">
          <Bell size={18} />
          该学一点了
          <button
            onClick={() => {
              setReminder(false)
              goto('learn')
            }}
          >
            去学习
          </button>
          <button onClick={() => setReminder(false)}>稍后</button>
        </div>
      )}
      {toast && (
        <div className="toast" role="status" key={toast}>
          <Check size={17} />
          {toast}
        </div>
      )}
    </App.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
