import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Globe2, LockKeyhole, WandSparkles } from 'lucide-react'
import { api, kindLabels, useApp, type Point, type Kind } from './api'
import { Example } from './SkillDetail'
import { Modal, Spinner, ErrorNote, useTask } from './ui'

export function Create({ close, saved }: { close: () => void; saved: () => void }) {
  const { state, notify } = useApp()
  const { run, error, busy, setError } = useTask()
  const [draft, set] = useState({
    name: '',
    about: '',
    method: '',
    material: '',
    kind: 'style' as Kind,
    scope: '通用',
    interval: 3,
  })
  const [subject, setSubject] = useState('英语'),
    [example, setExample] = useState<Point>({ title: '', main: '', detail: '' })
  const [step, go] = useState(0),
    [share, setShare] = useState(false)
  const planning = ['plan', 'review'].includes(draft.kind)
  const scopeList = Array.from(
    new Set([
      '通用',
      '语言',
      '英语',
      '日语',
      '西班牙语',
      '计算机',
      'Python',
      '艺术',
      '音乐',
      '心理学',
      ...state.topics.map((t) => t.name),
    ]),
  )
  const valid =
    [draft.name, draft.about, draft.method, draft.scope].every((s) => s.trim()) &&
    (!planning || draft.interval > 0)
  function next() {
    if (step === 0) {
      go(1)
      setExample({ title: '', main: '', detail: '' })
      if (planning) void generate()
    }
    if (step === 1) {
      go(2)
      setError('')
    }
    if (step === 2)
      run(async () => {
        await api('skills', { ...draft, public: share, sample: example })
        notify(share ? 'Skill 已分享，其他用户可以直接应用' : '已保存到「我创建的」')
        saved()
      })
  }
  async function generate() {
    await run(async () => {
      const sample = await api<Point>('skills/preview', { skill: draft, subject })
      setExample(sample)
    })
  }
  return (
    <Modal
      title={['创建 Skill', '试运行', '确认分享范围'][step]}
      onClose={close}
      subtitle={
        [
          '用你自己的话，教 Agent 一种学习方法。',
          '可以调整样例，试运行不会计入学习进度。',
          '核对以下内容后，再决定是否分享到本机市场。',
        ][step]
      }
      footer={
        <div className="stack tight">
          <ErrorNote error={error} />
          <div className="row fit">
            {step > 0 && (
              <button
                className="secondary"
                onClick={() => {
                  go(step - 1)
                  setError('')
                }}
                disabled={busy}
              >
                <ArrowLeft size={17} />
                上一步
              </button>
            )}
            <button
              className="primary"
              disabled={
                busy ||
                !valid ||
                (step === 1 && [example.title, example.main, example.detail].some((s) => !s.trim()))
              }
              onClick={next}
            >
              {busy ? <Spinner /> : step === 2 ? <Check size={18} /> : null}
              {step === 0 ? '试运行' : step === 1 ? '预览分享内容' : share ? '确认分享' : '仅自己使用'}
              {step < 2 && <ArrowRight size={18} />}
            </button>
          </div>
        </div>
      }
    >
      {step === 0 ? (
        <div className="stack">
          <label>
            Skill 名称
            <input
              maxLength={28}
              placeholder="例如，把算法讲成小故事"
              value={draft.name}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            一句话介绍
            <input
              maxLength={100}
              placeholder="能帮学习者做到什么？"
              value={draft.about}
              onChange={(e) => set({ ...draft, about: e.target.value })}
            />
          </label>
          <div className="two-col">
            <label>
              主要作用
              <select value={draft.kind} onChange={(e) => set({ ...draft, kind: e.target.value as Kind })}>
                {Object.entries(kindLabels).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              适用范围
              <input
                value={draft.scope}
                list="subjects"
                maxLength={24}
                placeholder="通用、领域或语种"
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const scope = e.target.value
                  set({ ...draft, scope })
                  setSubject(
                    (
                      {
                        通用: '英语',
                        计算机: 'Python',
                        语言: '英语',
                        艺术: '动漫绘画',
                        音乐: '乐理',
                      } as Record<string, string>
                    )[scope] || scope,
                  )
                }}
              />
              <datalist id="subjects">
                {scopeList.map((s) => (
                  <option value={s} key={s} />
                ))}
              </datalist>
            </label>
          </div>
          {planning && (
            <label>
              {draft.kind === 'plan' ? '建议每日张数' : '复习间隔天数'}
              <input
                type="number"
                min={1}
                max={30}
                value={draft.interval || ''}
                onChange={(e) =>
                  set({ ...draft, interval: Math.max(0, Math.min(30, Math.floor(Number(e.target.value)))) })
                }
              />
            </label>
          )}
          <label>
            具体怎么做
            <textarea
              rows={4}
              maxLength={800}
              placeholder="例如，先用身边的东西比喻抽象概念。深入了解时，引导用户自己举例。"
              value={draft.method}
              onChange={(e) => set({ ...draft, method: e.target.value })}
            />
          </label>
          <label>
            随 Skill 分享的材料（选填）
            <textarea
              rows={2}
              placeholder="仅填写可以公开的内容"
              maxLength={2000}
              value={draft.material}
              onChange={(e) => set({ ...draft, material: e.target.value })}
            />
          </label>
        </div>
      ) : step === 1 ? (
        <div className="stack">
          {!planning && (
            <>
              <label>
                试讲主题
                <input
                  value={subject}
                  maxLength={40}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="选择一个公开的示例主题"
                />
              </label>
              <button className="secondary" disabled={!subject || busy} onClick={generate}>
                {busy ? <Spinner /> : <WandSparkles size={17} />}用这个方法生成样卡
              </button>
              {example.origin === 'library' && (
                <p className="notice">模型暂不可用，当前为本地示例。请修改成能展示你方法的样卡。</p>
              )}
            </>
          )}
          <div className="sample-editor stack tight">
            <h4>{planning ? '安排预览' : '样卡内容，也可以自己写'}</h4>
            <label>
              主题
              <input
                maxLength={18}
                value={example.title}
                onChange={(e) => setExample({ ...example, title: e.target.value })}
              />
            </label>
            <label>
              {planning ? '安排说明' : '核心内容'}
              <textarea
                rows={2}
                maxLength={planning ? 100 : 64}
                value={example.main}
                onChange={(e) => setExample({ ...example, main: e.target.value })}
              />
            </label>
            <label>
              补充说明
              <input
                maxLength={58}
                value={example.detail}
                onChange={(e) => setExample({ ...example, detail: e.target.value })}
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="section-text">
            <h2>{draft.name}</h2>
            <p>
              {draft.scope} · {kindLabels[draft.kind]}
            </p>
            <p>{draft.about}</p>
          </div>
          <Example kind={draft.kind} interval={draft.interval} point={example} />
          <div className="section-text">
            <h4>教学方法</h4>
            <p>{draft.method}</p>
            {draft.material && (
              <>
                <h4>附带材料</h4>
                <p>{draft.material}</p>
              </>
            )}
          </div>
          <div className="public-toggle">
            <button className={!share ? 'chosen' : ''} onClick={() => setShare(false)}>
              <LockKeyhole size={17} />
              仅自己使用
            </button>
            <button className={share ? 'chosen' : ''} onClick={() => setShare(true)}>
              <Globe2 size={17} />
              分享到市场
            </button>
          </div>
          <p className="hint">
            {share
              ? '其他档案会看到以上内容，可在市场使用。你的昵称、私人材料、对话和进度不随 Skill 公开。'
              : '仅保存在当前档案中，以后仍可分享。'}
          </p>
        </div>
      )}
    </Modal>
  )
}
