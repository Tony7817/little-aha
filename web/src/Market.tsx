import { useEffect, useState } from 'react'
import { Plus, ChevronRight, Check, Search, Trophy, Info, ArrowUpRight, X } from 'lucide-react'
import { api, kindLabels, useApp, type Kind, type Skill } from './api'
import { Badge, ErrorNote, Spinner, Marker, useTask } from './ui'
import { SkillDetail, Rate } from './SkillDetail'
import { Create } from './Create'

const domains: Record<string, string[]> = {
  全部: [],
  通用: ['通用'],
  语言: ['语言', '英语', '西班牙语', '日语', '法语', '韩语', '德语'],
  计算机: ['计算机', 'Python', 'SQL', '算法', '机器学习', 'Go', 'Java', 'JavaScript'],
  艺术: ['艺术', '绘画', '摄影', '动漫绘画', '设计'],
  音乐: ['音乐', '钢琴', '吉他', '乐理'],
}
function ProofBadge({ skill: s }: { skill: Skill }) {
  if (!s.evidence?.score) return <span className="muted">待验证</span>
  return (
    <span className="rate">
      <Rate data={s.evidence} /> <span>· 演示</span>
    </span>
  )
}
export function Market() {
  const { state } = useApp()
  const [tab, setTab] = useState(0),
    [domain, setDomain] = useState('全部'),
    [scope, setScope] = useState(''),
    [query, setQuery] = useState('')
  const [kind, chooseKind] = useState<Kind>('content'),
    [details, showDetails] = useState(false)
  const [items, setItems] = useState<Skill[]>([]),
    [current, setCurrent] = useState<Skill>(),
    [creating, create] = useState(false)
  const { busy, error, run } = useTask()
  function fetchSkills() {
    void run(async () => {
      const result = await api<{ items: Skill[] }>('skills')
      setItems(result.items)
    })
  }
  useEffect(() => {
    fetchSkills()
  }, [])
  const chosen = new Set(state.topics.flatMap((t) => t.methods.map((m) => m.id)))
  const q = query.trim().toLowerCase()
  const options = Object.keys(domains)
  const all = items.filter((s) => {
    if ((tab === 2 && !s.mine) || (tab === 0 && !s.public && !s.mine) || (tab === 1 && !s.public))
      return false
    if (domain !== '全部' && !(scope ? s.scope === scope : domains[domain]?.includes(s.scope))) return false
    return !q || [s.name, s.about, s.scope, kindLabels[s.kind], s.author].join(' ').toLowerCase().includes(q)
  })
  const ranked = all
    .filter((s) => s.kind === kind && s.evidence?.score)
    .sort((a, b) => b.evidence!.score - a.evidence!.score)
  const list = tab === 1 ? ranked : all
  const langs = Array.from(
    new Set(items.filter((s) => domains.语言.includes(s.scope) && s.scope !== '语言').map((s) => s.scope)),
  )
  function reset() {
    setQuery('')
    setDomain('全部')
    setScope('')
  }
  function reload() {
    create(false)
    setCurrent(undefined)
    fetchSkills()
  }
  return (
    <main className="content-page market enter">
      <div className="page-heading">
        <h1>
          Skill <Marker>市场</Marker>
        </h1>
        <button className="primary" onClick={() => create(true)}>
          <Plus size={18} />
          创建 Skill
        </button>
      </div>
      <div className="market-tools">
        <div className="market-tabs">
          {['发现', '效果榜', '我创建的'].map((s, i) => (
            <button
              key={s}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i)
                reset()
              }}
            >
              {i === 1 && <Trophy size={16} />}
              {s}
            </button>
          ))}
        </div>
        <div className="search">
          <Search size={17} />
          <input
            type="search"
            value={query}
            placeholder="搜索方法或领域"
            aria-label="搜索 Skill"
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="清空搜索" onClick={() => setQuery('')}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="filters">
        {options.map((s) => (
          <button
            aria-pressed={domain === s}
            key={s}
            onClick={() => {
              setDomain(s)
              setScope('')
            }}
          >
            {s}
          </button>
        ))}
        {domain === '语言' && (
          <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="语种">
            <option value="">所有语种</option>
            {langs.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        )}
      </div>
      {tab === 1 && (
        <section className="ranking">
          <div className="rank-head">
            <div>
              <h3>
                学习效果榜<span>演示数据</span>
              </h3>
              <button className="text-muted" onClick={() => showDetails(!details)}>
                <Info size={15} />
                排名怎么算？
              </button>
            </div>
            <select aria-label="榜单用途" value={kind} onChange={(e) => chooseKind(e.target.value as Kind)}>
              {Object.entries(kindLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {details && (
            <p className="notice">
              按同一用途、任务和起点比较。示例中每个方法至少有 30 个独立样本，按完成率的 95% Wilson
              置信下限排序，兼顾样本量与结果。使用人数不影响排名，未验证的方法可以在「发现」试用。
            </p>
          )}
          {ranked[0]?.evidence && (
            <p className="hint">
              {ranked[0].evidence.task} · {ranked[0].evidence.cohort} · {ranked[0].evidence.days} 天
            </p>
          )}
          {ranked.map((s, i) => (
            <button className="rank-row" key={s.id} onClick={() => setCurrent(s)}>
              <b className={'rank n' + i}>{String(i + 1).padStart(2, '0')}</b>
              <Badge skill={s} />
              <div className="rank-name">
                <strong>{s.name}</strong>
                <span>
                  {s.scope} · {s.evidence!.sample} 人参加
                </span>
              </div>
              <b className="rank-score">
                <Rate data={s.evidence!} />
              </b>
              <ChevronRight size={17} />
            </button>
          ))}
        </section>
      )}
      {tab !== 1 && (
        <section className="skill-grid">
          {list.map((s) => (
            <button key={s.id} className="skill-tile" onClick={() => setCurrent(s)}>
              <div className="tile-top">
                <Badge skill={s} size={24} />
                <span className="scope">{s.scope}</span>
                {chosen.has(s.id) && (
                  <small className="applied">
                    <Check size={13} />
                    已应用
                  </small>
                )}
                <ArrowUpRight size={17} />
              </div>
              <h3>{s.name}</h3>
              <p>{s.about}</p>
              <div className="tile-bottom">
                <span>{kindLabels[s.kind]}</span>
                {s.mine ? <span>{s.public ? '已分享' : '仅自己可见'}</span> : <ProofBadge skill={s} />}
              </div>
            </button>
          ))}
        </section>
      )}
      {busy && !items.length && (
        <div className="empty">
          <Spinner />
          正在加载…
        </div>
      )}
      <ErrorNote error={error} />
      {!list.length && !busy && !error && (
        <section className="empty">
          <img src="/star.png" alt="" width="125" />
          <h3>
            {tab === 2 && !q
              ? '把你的学习方法整理成 Skill'
              : tab === 1
                ? '这个分类还没有可比的结果'
                : '没找到匹配的方法'}
          </h3>
          {tab === 2 ? (
            <button className="primary" onClick={() => create(true)}>
              <Plus size={17} />
              创建我的第一个 Skill
            </button>
          ) : (
            <button
              className="link"
              onClick={() => {
                reset()
                setTab(0)
              }}
            >
              看看全部 Skill
              <ChevronRight size={16} />
            </button>
          )}
        </section>
      )}
      {creating && (
        <Create
          close={() => create(false)}
          saved={() => {
            reset()
            setTab(2)
            reload()
          }}
        />
      )}
      {current && <SkillDetail skill={current} close={() => setCurrent(undefined)} changed={reload} />}
    </main>
  )
}
