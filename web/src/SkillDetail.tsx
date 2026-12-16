import { useState } from 'react'
import {
  Check,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Layers3,
  Plus,
  ShieldCheck,
  CalendarClock,
} from 'lucide-react'
import {
  api,
  blankDraft,
  kindLabels,
  matches,
  useApp,
  type Skill,
  type Topic,
  type Point,
  type Kind,
  type Evidence,
} from './api'
import { Badge, ErrorNote, Modal, Source, Spinner, useTask } from './ui'

export function Example({ point, kind, interval }: { point: Point; kind: Kind; interval: number }) {
  const plan = kind === 'plan' || kind === 'review'
  return (
    <div className="preview">
      <div>
        <span>
          {plan ? <CalendarClock size={15} /> : <Layers3 size={15} />}
          {plan ? '安排示例' : '体验样卡'}
        </span>
        {plan && <b>{kind === 'plan' ? '建议每天 ' + interval + ' 张' : '间隔 ' + interval + ' 天'}</b>}
      </div>
      <h4>{point.title}</h4>
      <strong>{point.main}</strong>
      <p>{point.detail}</p>
    </div>
  )
}
export function Rate({ data }: { data: Evidence }) {
  return <>{Math.round((100 * data.success) / data.sample)}%</>
}
function Proof({ data }: { data?: Evidence }) {
  if (!data?.score)
    return (
      <div className="proof">
        <h4>
          <Clock3 size={16} />
          效果待验证
        </h4>
        <p>暂无足够的可比结果，可以先试用。应用人数不计入效果。</p>
      </div>
    )
  return (
    <div className="proof">
      <h4>
        <ShieldCheck size={17} />
        效果依据 {data.demo && <small>演示数据</small>}
      </h4>
      <p>
        {data.cohort} · 观察 {data.days} 天
      </p>
      <p>
        {data.task}，{data.success} / {data.sample} 人完成（
        <Rate data={data} />）
      </p>
      <p>仅与同类任务比较，榜单同时考虑样本量和完成率。</p>
    </div>
  )
}
export function SkillDetail({
  skill: s,
  close,
  changed,
}: {
  skill: Skill
  close: () => void
  changed: () => void
}) {
  const { state, notify, update } = useApp()
  const { busy, run, error } = useTask()
  const eligible = state.topics.filter((t) => matches(s, t))
  const [selected, select] = useState(eligible.length === 1 ? eligible[0].id : 0)
  const [level, setLevel] = useState(''),
    [replacing, setReplacing] = useState(false),
    [publishing, publish] = useState(false)
  const [adding, setAdding] = useState(false)
  const topic = eligible.find((t) => t.id === selected)
  const old = topic?.methods.find((m) => m.kind === s.kind)
  const applied = old?.id === s.id
  async function apply(t: Topic) {
    await update('topics/' + t.id + '/skills', { skillId: s.id, remove: applied, replace: replacing })
    notify(applied ? '已停用，后续交给 Agent 安排' : '已应用到' + t.name + '，从后续卡片生效')
    changed()
  }
  function act() {
    if (old && !applied && !replacing) {
      setReplacing(true)
      return
    }
    if (topic) {
      run(() => apply(topic))
      return
    }
    if (eligible.length) return
    if (!adding) {
      setAdding(true)
      return
    }
    run(async () => {
      const result = await update('topics', {
        mode: 'add',
        items: [{ ...blankDraft(), name: s.scope, goal: s.scope, level: level || '不清楚' }],
      })
      await apply(result.topics.at(-1)!)
    })
  }
  function share() {
    if (!publishing) {
      publish(true)
      return
    }
    run(async () => {
      await api('skills/' + s.id, { public: !s.public }, 'PATCH')
      notify(s.public ? '已停止分享' : '其他本地用户现在可以应用这个 Skill')
      changed()
    })
  }
  return (
    <Modal
      title="Skill 详情"
      onClose={close}
      footer={
        <div className="stack tight">
          <ErrorNote error={error} />
          {publishing ? (
            <>
              <div className="notice">
                {s.public
                  ? '停止分享后，其他人的学习项会停用这个方法，保留已看记录。'
                  : '确认公开本页的名称、适用范围、方法、样例和所附材料。个人资料和学习记录不会公开。'}
              </div>
              <div className="row fit">
                <button className="secondary" onClick={() => publish(false)}>
                  取消
                </button>
                <button className="primary" onClick={share} disabled={busy}>
                  {busy && <Spinner />}
                  {s.public ? '确认停止分享' : '确认分享'}
                </button>
              </div>
            </>
          ) : (
            <>
              {eligible.length > 1 && (
                <select
                  aria-label="选择应用的学习项"
                  value={selected}
                  onChange={(e) => {
                    select(Number(e.target.value))
                    setReplacing(false)
                  }}
                >
                  <option value={0}>选择学习项</option>
                  {eligible.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.goal}
                      {t.methods.some((m) => m.id === s.id) ? '（已应用）' : ''}
                    </option>
                  ))}
                </select>
              )}
              {adding && (
                <input
                  aria-label="新增学习项水平"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  placeholder={'你目前的' + s.scope + '水平（选填）'}
                  maxLength={120}
                />
              )}
              {replacing && (
                <div className="notice">
                  同一项的{kindLabels[s.kind]}已在用「{old?.name}」。换用后会保留已看记录。
                </div>
              )}
              <div className="row fit">
                {s.mine && (
                  <button className="secondary" disabled={busy} onClick={share}>
                    {s.public ? <EyeOff size={16} /> : <Eye size={16} />}
                    {s.public ? '停止分享' : '分享'}
                  </button>
                )}
                <button
                  className={applied ? 'secondary' : 'primary'}
                  disabled={busy || (eligible.length > 1 && !selected)}
                  onClick={act}
                >
                  {busy ? (
                    <Spinner />
                  ) : applied ? (
                    <Check size={17} />
                  ) : !eligible.length ? (
                    <Plus size={17} />
                  ) : (
                    <ChevronRight size={17} />
                  )}
                  {applied
                    ? '停用此 Skill'
                    : !eligible.length
                      ? adding
                        ? '确认添加并应用'
                        : '新增' + s.scope + '并应用'
                      : replacing
                        ? '确认换用'
                        : topic
                          ? '应用到' + topic.name
                          : '选择后应用'}
                </button>
              </div>
            </>
          )}
        </div>
      }
    >
      <div className="stack">
        <div className="skill-intro">
          <Badge skill={s} size={29} />
          <div>
            <h2>{s.name}</h2>
            <span>
              {s.scope} · {kindLabels[s.kind]}
              {s.mine ? (s.public ? ' · 已分享' : ' · 仅自己可见') : ''}
            </span>
          </div>
        </div>
        <p>{s.about}</p>
        <Example point={s.sample} kind={s.kind} interval={s.interval} />
        <div className="section-text">
          <h4>它会怎样教</h4>
          <p>{s.method}</p>
          <Source skill={s} />
        </div>
        {s.material && (
          <div className="section-text">
            <h4>附带材料</h4>
            <p>{s.material}</p>
          </div>
        )}
        <Proof data={s.evidence} />
        <p className="hint">只影响选中的学习项，随时可以停用。明确设置的目标、张数和已有进度都会保留。</p>
      </div>
    </Modal>
  )
}
