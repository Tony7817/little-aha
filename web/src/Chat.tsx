import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowUp, Check, Redo2 } from 'lucide-react'
import { api, message, streamReply, useApp, type Message, type Card } from './api'
import { Modal, Spinner, ErrorNote } from './ui'

export function Chat({ card, close }: { card: Card; close: () => void }) {
  const { refresh } = useApp()
  const [history, setHistory] = useState<Message[]>([]),
    [input, setInput] = useState('')
  const [reply, setReply] = useState(''),
    [busy, setBusy] = useState(true),
    [error, setError] = useState('')
  const [remembered, setRemembered] = useState(false)
  const cancel = useRef(new AbortController()),
    end = useRef<HTMLDivElement>(null),
    retry = useRef('')
  const active = useRef(false)
  async function send(text: string, prior: Message[] = history) {
    if (active.current) return
    active.current = true
    retry.current = text
    setBusy(true)
    setRemembered(false)
    setError('')
    setInput('')
    setReply('')
    const h: Message[] = text ? [...prior, { role: 'user', text }] : prior
    setHistory(h)
    try {
      const data = await streamReply(card.id, text, setReply, cancel.current.signal)
      setReply('')
      setHistory([...h, { role: 'assistant', text: data.answer, origin: data.origin }])
      if (data.remembered) {
        setRemembered(true)
        void refresh()
      }
    } catch (err) {
      if (!cancel.current.signal.aborted) {
        setHistory(prior)
        setReply('')
        setError(message(err))
        setInput(text)
      }
    } finally {
      setBusy(false)
      active.current = false
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    cancel.current = controller
    api<{ messages: Message[] }>('cards/' + card.id + '/messages')
      .then(({ messages }) => {
        if (controller.signal.aborted) return
        if (messages.length) {
          setHistory(messages)
          setBusy(false)
        } else void send('', [])
      })
      .catch((err) => {
        setBusy(false)
        setError(message(err))
      })
    return () => controller.abort()
  }, [card.id])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [history, reply, remembered])
  function submit() {
    if (input.trim() && !busy) void send(input.trim())
  }
  const rows: Message[] = busy ? [...history, { role: 'assistant', text: reply }] : history
  return (
    <Modal
      title="深入了解"
      extraClass="chat"
      onClose={close}
      footer={
        <div className="chat-form">
          <ErrorNote error={error} />
          {error && (
            <button className="link" onClick={() => send(retry.current)}>
              <Redo2 size={15} />
              重新提问
            </button>
          )}
          {history.length === 1 && !busy && !input && (
            <div className="chat-suggest">
              {[card.title === '问比分' ? '比赛结束了呢？' : '能举个例子吗？', '出一道题考考我'].map((q) => (
                <button className="chip" key={q} onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}
          <div className="ask">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="向 AI 提问"
              placeholder="围绕这个点，接着问…"
              maxLength={1200}
              rows={1}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault()
                  submit()
                }
              }}
            />
            <button
              className="primary square"
              aria-label="发送问题"
              onClick={submit}
              disabled={busy || !input.trim()}
            >
              <ArrowUp size={21} />
            </button>
          </div>
        </div>
      }
    >
      <div className="quote">
        <b>{card.title}</b>
        <strong>{card.main}</strong>
        <span>{card.detail}</span>
      </div>
      <div className="messages" aria-live="polite">
        {rows.map((m, i) => (
          <div className={'msg ' + m.role} key={i}>
            {m.role === 'assistant' && <img width="28" height="28" src="/favicon.svg" alt="AI" />}
            <div className="bubble">
              {m.role === 'user' ? (
                m.text
              ) : m.text ? (
                <ReactMarkdown
                  skipHtml
                  remarkPlugins={[remarkGfm]}
                  components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}
                >
                  {m.text}
                </ReactMarkdown>
              ) : (
                <span className="thinking">
                  <Spinner size={15} />
                  正在想…
                </span>
              )}
              {m.origin === 'library' && <small>本地讲解 · 模型暂不可用</small>}
            </div>
          </div>
        ))}
        {remembered && (
          <p className="remember">
            <Check size={15} />
            已记入这一项的学习偏好，可在「我的」里修改。
          </p>
        )}
        <div ref={end} />
      </div>
    </Modal>
  )
}
