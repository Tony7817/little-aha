import { useEffect, useState } from 'react'
import {
  Bell,
  BookOpenCheck,
  Check,
  ChevronRight,
  Clock3,
  Focus,
  Pause,
  Play,
  Plus,
  Settings2,
  UsersRound,
  Sparkles,
  SlidersHorizontal,
  PenLine,
  Layers3,
} from 'lucide-react'
import { useApp, api, levels, quota, kindLabels, reactions, type Topic, type Card, type Skill } from './api'
import { Badge, ErrorNote, Marker, Modal, Spinner, useTask } from './ui'
import { AddTopics, Calibration, EditTopic } from './Topics'
import { SkillDetail } from './SkillDetail'

function History({ close }: { close: () => void }) {
  const { state } = useApp()
  const { busy, error, run } = useTask()
  const [items, setItems] = useState<Card[]>([]),
    [more, setMore] = useState(false),
    [topic, setTopic] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  function load(id: number, before?: number) {
    void run(async () => {
      const out = await api<{ items: Card[] }>('history?topic=' + id + (before ? '&before=' + before : ''))
      setMore(out.items.length === 50)
      setItems((old) => (before ? [...old, ...out.items] : out.items))
    })
  }
  useEffect(() => {
    load(0)
  }, [])
  return (
    <Modal title="学习记录" onClose={close} subtitle="仅记录看过的卡片，在这里回看不计入进度。">
      <div className="stack">
        <select
          aria-label="筛选学习记录"
          value={topic}
          disabled={busy}
          onChange={(e) => {
            const v = Number(e.target.value)
            setTopic(v)
            load(v)
          }}
        >
          <option value={0}>全部学习项</option>
          {state.topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} · {t.goal}
            </option>
          ))}
        </select>
        {!busy && items.length === 0 && <p className="subtle">暂时没有浏览记录。</p>}
        <div className="history-list">
          {items.map((c, i) => {
            const t = state.topics.find((t) => t.id === c.topicId),
              open = selected === c.id
            return (
              <div key={c.id}>
                {c.seenDay !== items[i - 1]?.seenDay && (
                  <h4 className="date">{c.seenDay === state.day ? '今天' : c.seenDay}</h4>
                )}
                <button
                  className="history-card"
                  onClick={() => setSelected(open ? null : c.id)}
                  aria-expanded={open}
                >
                  <div className="row">
                    <Badge name={t?.name} domain={t?.domain} size={18} />
                    <strong>{c.title}</strong>
                    {c.feedback && <small>{reactions[c.feedback]}</small>}
                    <ChevronRight size={17} className={open ? 'rotated' : ''} />
                  </div>
                  {open && (
                    <div className="history-full">
                      <b>{c.main}</b>
                      <span>{c.detail}</span>
                      <small>
                        {t?.name} · {c.origin === 'model' ? 'Agent 生成' : '精选短卡'} · {levels[c.tier]}
                        {c.reviewOf ? ' · 复习' : ''}
                      </small>
                    </div>
                  )}
                </button>
              </div>
            )
          })}
        </div>
        {more && (
          <button className="secondary" disabled={busy} onClick={() => load(topic, items.at(-1)?.seenAt)}>
            加载更早记录
          </button>
        )}
        {busy && <Spinner />}
        <ErrorNote error={error} />
      </div>
    </Modal>
  )
}
function Settings({ close }: { close: () => void }) {
  const { state, update, notify } = useApp()
  const [name, setName] = useState(state.user.name),
    [time, setTime] = useState(state.user.reminder)
  const { busy, error, run } = useTask()
  function save() {
    run(async () => {
      if (time && 'Notification' in window && Notification.permission === 'default') {
        try {
          await Notification.requestPermission()
        } catch {}
      }
      await update('profile', { name, reminder: time }, 'PATCH')
      close()
      notify('已保存个人偏好')
    })
  }
  return (
    <Modal
      title="个人偏好"
      onClose={close}
      footer={
        <button onClick={save} className="primary" disabled={busy || !name.trim()}>
          {busy ? <Spinner /> : <Check size={17} />}保存偏好
        </button>
      }
    >
      <div className="stack">
        <label>
          昵称
          <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="setting-box">
          <div className="row">
            <Bell size={18} />
            <strong>每日提醒</strong>
            <button
              role="switch"
              className="switch"
              aria-label="每日提醒"
              aria-checked={!!time}
              onClick={() => setTime(time ? '' : '09:00')}
            >
              <i />
            </button>
          </div>
          {time && (
            <input aria-label="提醒时间" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          )}
          <p className="hint">网页保持打开时按本机时间提醒。关闭提醒不影响每天准备卡片。</p>
        </div>
        <div className="setting-box">
          <strong>学习助手</strong>
          <p className="subtle">
            {state.model.enabled ? state.model.model + ' · ' + state.model.effort : '本地卡库模式'}
          </p>
          <p className="hint">
            学习目标和个人材料会随请求发送到已配置的模型。你的对话和浏览记录只保存在本机服务。
          </p>
        </div>
      </div>
      <ErrorNote error={error} />
    </Modal>
  )
}
export function Me({ accounts }: { accounts: () => void }) {
  const { state, update, goto, notify } = useApp()
  const { user, topics } = state
  const [panel, setPanel] = useState(''),
    [editing, setEditing] = useState<Topic>(),
    [detail, setDetail] = useState<Skill>()
  const { run, busy, error } = useTask()
  function close() {
    setPanel('')
    setEditing(undefined)
    setDetail(undefined)
  }
  function focus(t: Topic) {
    run(async () => {
      await update('focus', { topicId: user.focus === t.id ? 0 : t.id })
      goto('learn')
    })
  }
  function pause(t: Topic) {
    run(async () => {
      await update('topics/' + t.id, { paused: !t.paused }, 'PATCH')
      notify(t.name + (t.paused ? '已恢复' : '已暂停'))
    })
  }
  const active = topics.filter((t) => !t.paused)
  const methodCount = new Set(topics.flatMap((t) => t.methods.map((s) => s.id))).size
  const menu = [
    { icon: Sparkles, label: 'Agent 对我的了解', call: () => setPanel('insights') },
    { icon: Clock3, label: '学习记录', call: () => setPanel('history') },
    { icon: Layers3, label: '我的 Skill', call: () => setPanel('methods') },
    { icon: Settings2, label: '个人偏好', call: () => setPanel('settings') },
    { icon: UsersRound, label: '切换学习档案', call: accounts },
  ]
  return (
    <main className="content-page me enter">
      <div className="page-heading">
        <h1>
          <Marker>我的</Marker>
        </h1>
        <button className="secondary small" onClick={() => setPanel('settings')}>
          <SlidersHorizontal size={16} />
          个人偏好
        </button>
      </div>
      <section className="profile">
        <div className="profile-main">
          <img src="/favicon.svg" alt="" width="58" />
          <div>
            <h2>{user.name}</h2>
            <p>{active.length ? '正在学习 ' + active.length + ' 个方向' : '学习档案'}</p>
          </div>
        </div>
        <div className="stats">
          <button onClick={() => setPanel('history')}>
            <b>{state.today}</b>
            <span>今天已看</span>
          </button>
          <button onClick={() => setPanel('history')}>
            <b>{state.total}</b>
            <span>累计浏览</span>
          </button>
          <button onClick={() => setPanel('methods')}>
            <b>{methodCount}</b>
            <span>在用 Skill</span>
          </button>
        </div>
      </section>
      <div className="my-grid">
        <section className="topic-section">
          <div className="subhead">
            <h2>学习清单</h2>
            <button className="link" onClick={() => setPanel('add')}>
              <Plus size={17} />
              添加学习项
            </button>
          </div>
          <ErrorNote error={error} />
          <div className="topic-list">
            {topics.map((t) => {
              const n = quota(t)
              return (
                <article className={'topic-row ' + (t.paused ? 'paused' : '')} key={t.id}>
                  <button className="open-topic" onClick={() => setEditing(t)}>
                    <Badge name={t.name} domain={t.domain} size={24} />
                    <div>
                      <h3>
                        {t.name}
                        {t.paused && <small>已暂停</small>}
                        {t.id === user.focus && <small>专注中</small>}
                      </h3>
                      <p>{t.goal === t.name ? t.level || '待了解水平' : t.goal}</p>
                    </div>
                    <span className="edit-btn">
                      <PenLine size={15} />
                      修改目标
                    </span>
                  </button>
                  <div className="topic-status row">
                    <span>
                      <BookOpenCheck size={15} />
                      {n ? '今天 ' + t.today + ' / ' + n + ' 张' : '今天已看 ' + t.today + ' 张'}
                    </span>
                    <span>{levels[t.tier + t.shift]}</span>
                    {t.methods.length > 0 && <span>{t.methods.length} 个 Skill</span>}
                  </div>
                  {n > 0 && (
                    <div className="progress">
                      <i style={{ width: Math.min(100, (t.today / n) * 100) + '%' }} />
                    </div>
                  )}
                  <div className="topic-controls">
                    {!t.paused && (
                      <button disabled={busy} onClick={() => focus(t)}>
                        <Focus size={15} />
                        {user.focus === t.id ? '退出专注' : '只学这项'}
                      </button>
                    )}
                    <button onClick={() => pause(t)} disabled={busy}>
                      {t.paused ? (
                        <>
                          <Play size={14} />
                          恢复学习
                        </>
                      ) : (
                        <>
                          <Pause size={14} />
                          暂停
                        </>
                      )}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
        <aside className="account-menu">
          <h2>学习管理</h2>
          <div className="menu-list">
            {menu
              .filter((m) => m.label !== '个人偏好')
              .map(({ label, icon: Icon, call }) => (
                <button key={label} className="list-item" onClick={call}>
                  <Icon size={19} />
                  <strong>{label}</strong>
                  <ChevronRight size={17} />
                </button>
              ))}
          </div>
        </aside>
      </div>
      {panel === 'settings' && <Settings close={close} />}
      {panel === 'history' && <History close={close} />}
      {panel === 'add' && <AddTopics close={close} />}
      {panel === 'insights' && (
        <Modal title="Agent 对我的了解" subtitle="每个方向单独校准。你填写的目标和水平优先。" onClose={close}>
          <div className="stack">
            {topics.map((t) => (
              <article key={t.id} className="insight">
                <div className="row">
                  <Badge name={t.name} size={17} />
                  <strong>{t.name}</strong>
                  <button
                    className="link"
                    onClick={() => {
                      setPanel('')
                      setEditing(t)
                    }}
                  >
                    <PenLine size={15} />
                    纠正
                  </button>
                </div>
                <p>目标　{t.goal}</p>
                <p>水平　{t.level || '还在了解'}</p>
                <p>兴趣　{t.interest || '还在了解'}</p>
                <Calibration topic={t} />
              </article>
            ))}
          </div>
        </Modal>
      )}
      {panel === 'methods' && (
        <Modal
          title="我的 Skill"
          onClose={close}
          footer={
            <button className="primary" onClick={() => goto('market')}>
              前往 Skill 市场
            </button>
          }
        >
          <div className="stack">
            {topics.map((t) => (
              <article key={t.id} className="insight">
                <div className="row">
                  <Badge name={t.name} size={18} />
                  <strong>{t.name}</strong>
                </div>
                {t.methods.length ? (
                  t.methods.map((s) => (
                    <button
                      className="list-item"
                      key={s.id}
                      onClick={() => {
                        setPanel('')
                        setDetail(s)
                      }}
                    >
                      <span className="subtle">{kindLabels[s.kind]}</span>
                      <strong>{s.name}</strong>
                      <ChevronRight size={16} />
                    </button>
                  ))
                ) : (
                  <p className="subtle">由 Agent 按你的目标安排。</p>
                )}
              </article>
            ))}
            <p className="hint">
              点击方法查看详情或停用。自己创建和分享的 Skill 可在市场「我创建的」中管理。
            </p>
          </div>
        </Modal>
      )}
      {editing && <EditTopic topic={editing} close={close} />}
      {detail && <SkillDetail skill={detail} close={close} changed={close} />}
    </main>
  )
}
