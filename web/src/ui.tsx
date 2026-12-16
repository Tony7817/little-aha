import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  X,
  LoaderCircle,
  AlertCircle,
  Target,
  ArrowUpRight,
  ChartNoAxesColumn,
  Headphones,
  Lightbulb,
  PenTool,
  Music2,
  Brain,
  Orbit,
  Languages,
  Globe2,
  CodeXml,
  Palette,
  Coffee,
  Camera,
  BookOpenText,
  NotebookPen,
  KeyboardMusic,
  TimerReset,
  Goal,
  MessageCircle,
  Mic2,
  GraduationCap,
  Guitar,
  WandSparkles,
  Bot,
  MapPinned,
  Dumbbell,
  Shapes,
  Volleyball,
  AudioLines,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import type { Skill } from './api'
import { message } from './api'

export function Spinner({ size = 18 }: { size?: number }) {
  return <LoaderCircle size={size} className="spin" />
}
export function Brand() {
  return (
    <div className="brand">
      <img src="/favicon.svg" alt="" />
      每天学亿点
    </div>
  )
}
export function Marker({ children }: { children: ReactNode }) {
  return (
    <span className="marked">
      {children}
      <svg aria-hidden="true" viewBox="0 0 186 20" preserveAspectRatio="none">
        <path d="M5 13Q85 1 181 9L180 15Q87 11 4 19Z" fill="currentColor" />
        <path d="M2 13Q93 0 184 10" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  )
}
export function ErrorNote({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="error-note">
      <AlertCircle size={17} />
      {error}
    </p>
  ) : null
}
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const working = useRef(false)
  async function run(task: () => Promise<unknown>) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (err) {
      setError(message(err))
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  return { run, busy, error, setError }
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
  extraClass = '',
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  extraClass?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className={'modal ' + (wide ? 'wide ' : '') + extraClass}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-frame">
        <header className="modal-head">
          <div>
            <h2 id={id}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" aria-label="关闭" onClick={onClose}>
            <X size={22} />
          </button>
        </header>
        <section className="modal-body">{children}</section>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </dialog>
  )
}
const icons: Record<string, [LucideIcon, string]> = {
  英语: [MessageCircle, 'blue'],
  语言: [Languages, 'blue'],
  西班牙语: [Globe2, 'coral'],
  日语: [MapPinned, 'rose'],
  法语: [Mic2, 'purple'],
  计算机: [CodeXml, 'mint'],
  JavaScript: [CodeXml, 'yellow'],
  Python: [CodeXml, 'blue'],
  算法: [Shapes, 'mint'],
  机器学习: [Bot, 'purple'],
  音乐: [Headphones, 'coral'],
  钢琴: [KeyboardMusic, 'purple'],
  吉他: [Guitar, 'yellow'],
  乐理: [Music2, 'purple'],
  艺术: [Palette, 'rose'],
  动漫绘画: [PenTool, 'rose'],
  绘画: [Palette, 'coral'],
  摄影: [Camera, 'mint'],
  人文: [BookOpenText, 'blue'],
  心理学: [Brain, 'purple'],
  写作: [NotebookPen, 'blue'],
  经济学: [ChartNoAxesColumn, 'mint'],
  科学: [Orbit, 'blue'],
  数学: [Shapes, 'blue'],
  生活: [Coffee, 'yellow'],
  运动: [Dumbbell, 'blue'],
  football: [Volleyball, 'mint'],
  context: [BookOpen, 'blue'],
  spanish: [Globe2, 'coral'],
  figure: [PenTool, 'rose'],
  'one-line': [Lightbulb, 'yellow'],
  goal: [Target, 'blue'],
  space: [TimerReset, 'purple'],
  recall: [TimerReset, 'mint'],
  practice: [Goal, 'coral'],
  gesture: [NotebookPen, 'yellow'],
  theory: [Music2, 'purple'],
  colour: [Palette, 'mint'],
  rhythm: [AudioLines, 'coral'],
  language: [Mic2, 'blue'],
  contrast: [Languages, 'yellow'],
  feynman: [WandSparkles, 'rose'],
  pair: [BookOpenText, 'blue'],
  week: [TimerReset, 'blue'],
  通用: [Sparkles, 'blue'],
  content: [GraduationCap, 'yellow'],
  review: [TimerReset, 'mint'],
  plan: [Target, 'blue'],
  style: [Lightbulb, 'purple'],
}
export function Badge({
  name,
  domain,
  skill,
  size = 23,
}: {
  name?: string
  domain?: string
  skill?: Skill
  size?: number
}) {
  const item = [skill?.id, name, skill?.scope, domain, skill?.kind].find((k) => k && icons[k])
  const [Icon, color] = item ? icons[item] : [BookOpen, 'blue']
  return (
    <span aria-hidden="true" className={'badge ' + color}>
      <Icon size={size} strokeWidth={2} />
    </span>
  )
}
export function Source({ skill }: { skill: Skill }) {
  return skill.source ? (
    <a className="source" target="_blank" rel="noreferrer" href={skill.source}>
      参考 {skill.author} 的教学方法 <ArrowUpRight size={14} />
    </a>
  ) : null
}
