import { useState } from 'react'
import {
  ArrowUp,
  Plus,
  Trash2,
  Check,
  ArrowRight,
  Bot,
  RotateCcw,
  ClipboardList,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { api, blankDraft, levels, quota, useApp, type Draft, type Topic } from './api'
import { Badge, ErrorNote, Modal, Spinner, useTask } from './ui'

export function AddTopics({ close }: { close: () => void }) {
  const { update, notify } = useApp()
  const [items, setItems] = useState<Draft[]>([]),
    [text, setText] = useState(''),
    [manual, setManual] = useState(false)
  const [operation, setOperation] = useState(''),
    [expanded, setExpanded] = useState<number | null>(null)
  const { busy, run, error, setError } = useTask()
  function organize() {
    if (!text.trim()) return
    setOperation('sort')
    run(async () => {
      const data = await api<{ items: Draft[] }>('intake', { text, items, mode: 'list' })
      if (!data.items?.length && !items.length) throw Error('没找到明确的学习方向，可以举个具体例子吗？')
      setItems(data.items ?? [])
      setText('')
      setExpanded(null)
    })
  }
  function addRow() {
    setItems([...items, blankDraft()])
    setExpanded(items.length)
  }
  function patch(index: number, d: Partial<Draft>) {
    setItems(items.map((v, i) => (index === i ? { ...v, ...d } : v)))
  }
  function save() {
    setOperation('save')
    run(async () => {
      const drafts = items.map((d) => ({ ...d, level: d.level || '不清楚' }))
      await update('topics', { items: drafts, mode: 'add' })
      notify('已加入 ' + items.length + ' 个学习项')
      close()
    })
  }
  const list = (
    <div className="drafts">
      {items.map((d, i) => (
        <div key={i} className="draft">
          <div className="row">
            <Badge name={d.name} domain={d.domain} size={18} />
            <input
              aria-label={'第' + (i + 1) + '项学习方向'}
              placeholder="学习方向，如日语"
              maxLength={40}
              value={d.name}
              onChange={(e) => patch(i, { name: e.target.value, domain: '' })}
            />
            <button
              className="icon-btn"
              aria-label="删除这项"
              disabled={busy}
              onClick={() => {
                setItems(items.filter((_, j) => j !== i))
                setExpanded(null)
              }}
            >
              <Trash2 size={17} />
            </button>
          </div>
          <input
            aria-label={'第' + (i + 1) + '项目标'}
            placeholder="具体想学什么？选填"
            maxLength={180}
            value={d.goal}
            onChange={(e) => patch(i, { goal: e.target.value })}
          />
          {expanded === i ? (
            <div className="stack tight">
              <input
                placeholder="当前水平，不确定可以留空"
                aria-label="当前水平"
                maxLength={120}
                value={d.level}
                onChange={(e) => patch(i, { level: e.target.value })}
              />
              <input
                placeholder="喜欢的场景或兴趣，选填"
                aria-label="兴趣"
                maxLength={120}
                value={d.interest}
                onChange={(e) => patch(i, { interest: e.target.value })}
              />
            </div>
          ) : null}
          <button className="text-muted" onClick={() => setExpanded(expanded === i ? null : i)}>
            {expanded === i ? (
              <>
                <ChevronUp size={15} />
                收起
              </>
            ) : (
              <>
                <ChevronDown size={15} />
                {[d.level, d.interest].filter(Boolean).join(' · ') || '补充水平和兴趣'}
              </>
            )}
          </button>
        </div>
      ))}
      {items.length > 0 && items.length < 10 && (
        <button className="outline-add" disabled={busy} onClick={addRow}>
          <Plus size={17} />
          手动加一项
        </button>
      )}
    </div>
  )
  return (
    <Modal
      title="添加学习项"
      onClose={close}
      footer={
        items.length ? (
          <button
            className="primary"
            onClick={save}
            disabled={busy || items.some((d) => !d.name.trim()) || Boolean(!manual && text.trim())}
          >
            {busy && operation === 'save' ? <Spinner /> : <Check size={18} />}确认添加 {items.length} 项
          </button>
        ) : null
      }
    >
      <div className="stack">
        <div className="segmented">
          <button
            aria-pressed={!manual}
            disabled={busy}
            onClick={() => {
              setManual(false)
              setError('')
            }}
          >
            <Bot size={17} />和 Agent 聊
          </button>
          <button
            aria-pressed={manual}
            disabled={busy}
            onClick={() => {
              setManual(true)
              if (!items.length) addRow()
              setError('')
            }}
          >
            <ClipboardList size={17} />
            手动添加
          </button>
        </div>
        {!manual && (
          <>
            <p className="subtle">
              {items.length
                ? '已整理成下面这些学习项。可以直接改，也可以告诉我怎么调整。'
                : '想学的东西可以一起说，我会帮你整理成几项。'}
            </p>
            <div className="draft-chat">
              <textarea
                aria-label="告诉 Agent 想学什么"
                placeholder={
                  items.length
                    ? '比如，再加一项日语，把 Python 改成 SQL。'
                    : '比如，想学 Python 做数据分析，还想学点西班牙语去旅行。'
                }
                value={text}
                maxLength={600}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault()
                    organize()
                  }
                }}
              />
              <button
                className="primary square"
                aria-label="整理学习项"
                onClick={organize}
                disabled={busy || !text.trim()}
              >
                {busy && operation === 'sort' ? <Spinner /> : <ArrowUp size={19} />}
              </button>
            </div>
          </>
        )}
        <ErrorNote error={error} />
        {list}
        {manual && items.length === 0 && (
          <button className="outline-add" onClick={addRow}>
            <Plus size={17} />
            添加一项
          </button>
        )}
        {items.length > 0 && <p className="hint">确认后保留原卡，新内容会在后续出现。每项的进度分别记录。</p>}
      </div>
    </Modal>
  )
}

export function Calibration({ topic: t }: { topic: Topic }) {
  const base = levels[t.tier],
    current = levels[t.tier + t.shift]
  return (
    <div className="calibration">
      <strong>
        <Sparkles size={16} />
        Agent 对这项的了解
      </strong>
      <p>
        起点为{base}
        {t.shift !== 0 ? (
          <>
            <ArrowRight size={13} />
            反馈后按{current}安排
          </>
        ) : t.latest === 'hard' ? (
          '，接下来拆得更细'
        ) : t.latest === 'easy' ? (
          '，接下来增加挑战'
        ) : (
          '，按这个难度选卡'
        )}
      </p>
      {t.avoid.length > 0 && <p>近期避开「{t.avoid.join('、')}」</p>}
      {t.preference && <p>偏好「{t.preference}」</p>}
    </div>
  )
}
export function EditTopic({ topic: t, close }: { topic: Topic; close: () => void }) {
  const { update, notify } = useApp()
  const { busy, run, error } = useTask()
  const [draft, set] = useState({
    goal: t.goal,
    level: t.level,
    interest: t.interest,
    daily: t.daily,
    preference: t.preference,
    material: t.material,
    reset: false,
  })
  const changed = draft.goal !== t.goal || draft.level !== t.level || draft.interest !== t.interest
  function save() {
    run(async () => {
      await update('topics/' + t.id, draft, 'PATCH')
      notify('已更新' + t.name + '，后续卡片会按新目标安排')
      close()
    })
  }
  return (
    <Modal
      title={'调整' + t.name + '目标'}
      subtitle="从后续卡片生效，已看记录会保留。"
      onClose={close}
      footer={
        <button className="primary" disabled={busy || !draft.goal.trim()} onClick={save}>
          {busy ? <Spinner /> : <Check size={18} />}保存修改
        </button>
      }
    >
      <div className="stack">
        <label>
          学习目标
          <textarea
            rows={2}
            value={draft.goal}
            maxLength={180}
            onChange={(e) => set({ ...draft, goal: e.target.value })}
          />
        </label>
        <label>
          当前水平
          <input
            value={draft.level}
            placeholder="用自己的话说就好"
            maxLength={120}
            onChange={(e) => set({ ...draft, level: e.target.value })}
          />
        </label>
        <label>
          兴趣和场景
          <input
            value={draft.interest}
            placeholder="比如旅行、电影、球赛"
            maxLength={120}
            onChange={(e) => set({ ...draft, interest: e.target.value })}
          />
        </label>
        <label>
          希望 Agent 记住的偏好
          <textarea
            rows={2}
            placeholder="例如多用口语表达"
            value={draft.preference}
            maxLength={300}
            onChange={(e) => set({ ...draft, preference: e.target.value })}
          />
        </label>
        <label>
          每日张数（选填）
          <input
            type="number"
            min={1}
            max={99}
            step={1}
            placeholder={
              t.methods.some((s) => s.kind === 'plan')
                ? '跟随计划 Skill，每天 ' + quota({ ...t, daily: 0 }) + ' 张'
                : '由 Agent 安排，不限张数'
            }
            value={draft.daily || ''}
            onChange={(e) =>
              set({ ...draft, daily: Math.min(99, Math.max(0, Math.floor(Number(e.target.value)))) })
            }
          />
        </label>
        <details open={Boolean(draft.material)}>
          <summary>仅用于这项的个人材料</summary>
          <p className="hint">
            可以粘贴笔记或学习资料。生成时会发给当前配置的模型，分享 Skill 时不会公开。请勿填写敏感信息。
          </p>
          <textarea
            rows={4}
            aria-label="个人材料"
            maxLength={3000}
            placeholder="在这里粘贴学习材料…"
            value={draft.material}
            onChange={(e) => set({ ...draft, material: e.target.value })}
          />
        </details>
        <Calibration topic={t} />
        {changed ? (
          <p className="hint">你主动修改了资料，保存后会以新描述为准，重新开始校准。</p>
        ) : (
          t.latest && (
            <button className="link" onClick={() => set({ ...draft, reset: !draft.reset })}>
              <RotateCcw size={15} />
              {draft.reset ? '取消重置' : '重置近期反馈对难度和选材的影响'}
            </button>
          )
        )}
        <ErrorNote error={error} />
      </div>
    </Modal>
  )
}
