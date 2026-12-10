import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Box, Code2, Coins, Globe2, Heart, Layers, MoonStar, Play, Radio, Smartphone, Sparkles, X } from 'lucide-react'
import type { Project, Run } from './types'
import { projectVisuals } from './projectVisuals'
import { kindFor } from './projectPresentation'

export const EMPTY_RUN: Run = { state: 'stopped', logs: [], url: null }
export const active = (run: Run) => Boolean(run.canStop) || ['running', 'starting', 'stopping'].includes(run.state)
export const statusText = (run: Run) => ({
  stopped: 'ยังไม่เปิด', starting: 'กำลังเริ่ม…', running: 'กำลังทำงาน', stopping: 'กำลังหยุด…', error: 'เปิดไม่สำเร็จ',
}[run.state])

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current()
      if (event.key === 'Tab') {
        const nodes = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), iframe, summary, [tabindex="0"]') || [])].filter(node => node.getClientRects().length > 0 && !node.closest('[inert]'))
        if (!nodes.length) { event.preventDefault(); return }
        const first = nodes[0], last = nodes[nodes.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { event.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', key)
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', key); before?.focus() }
  }, [])
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
      <header className="modal-header"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="ปิดหน้าต่าง"><X size={20} /></button></header>
      {children}
    </div>
  </div>
}

const emblems = { sage: Layers, blue: Heart, peach: Coins, violet: MoonStar, rose: Sparkles, sand: Box, mint: Radio }
export function Cover({ project, small = false }: { project: Pick<Project, 'name' | 'color' | 'coverUrl' | 'category'> & { iconUrl?: string; directory?: string }; small?: boolean }) {
  const Icon = emblems[project.color] || Layers
  const visuals = projectVisuals(project)
  const [failedCover, setFailedCover] = useState('')
  const [failedIcon, setFailedIcon] = useState('')
  const hasCover = Boolean(visuals.coverUrl) && failedCover !== visuals.coverUrl
  return <div className={`cover cover-${project.color} ${small ? 'cover-small' : ''}`} aria-hidden="true"
    onPointerMove={event => {
      if (small || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
      const rect = event.currentTarget.getBoundingClientRect()
      event.currentTarget.style.setProperty('--tilt-x', `${((event.clientY - rect.top) / rect.height - .5) * -12}deg`)
      event.currentTarget.style.setProperty('--tilt-y', `${((event.clientX - rect.left) / rect.width - .5) * 16}deg`)
    }}
    onPointerLeave={event => {
      event.currentTarget.style.removeProperty('--tilt-x')
      event.currentTarget.style.removeProperty('--tilt-y')
    }}
  >
    {hasCover ? <img key={visuals.coverUrl} src={visuals.coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedCover(visuals.coverUrl)} /> : null}
    {hasCover && <span className="cover-browser-bar"><i /><i /><i /><span>PROJECT PREVIEW</span></span>}
    <span className="cover-orbit orbit-one" /><span className="cover-orbit orbit-two" />
    <div className="cover-mini"><span /><span /><span /></div>
    <span className="cover-floor" />
    <div className="cover-object"><span className="cover-object-back" /><div className="cover-symbol"><Icon strokeWidth={1.5} />{visuals.iconUrl && failedIcon !== visuals.iconUrl && <img key={visuals.iconUrl} src={visuals.iconUrl} alt="" onError={() => setFailedIcon(visuals.iconUrl)} />}</div><span className="cover-spark spark-one" /><span className="cover-spark spark-two" /></div>
    <div className="cover-word">{project.name}<span>{project.category}</span></div>
    <span className="cover-corner"><ArrowUpRight size={17} /></span>
  </div>
}

export function WorkspaceSculpture() {
  return <div className="workspace-sculpture" aria-hidden="true">
    <div className="sculpture-glow" />
    <div className="sculpture-ring ring-back" />
    <div className="sculpture-stack">
      <span className="sculpture-layer layer-bottom" />
      <span className="sculpture-layer layer-middle" />
      <span className="sculpture-layer layer-top"><Layers size={56} strokeWidth={1.2} /><i /><i /><i /></span>
    </div>
    <div className="sculpture-satellite satellite-code"><Code2 size={22} /></div>
    <div className="sculpture-satellite satellite-spark"><Sparkles size={21} /></div>
    <span className="sculpture-ball ball-one" /><span className="sculpture-ball ball-two" />
    <span className="sculpture-caption"><span /> A LITTLE SPACE. ENDLESS POSSIBILITIES.</span>
  </div>
}

export function RunBadge({ run }: { run: Run }) {
  return <span className={`run-badge run-${run.state}`} title={statusText(run)}><i />{run.state === 'running' ? 'เปิดอยู่' : run.state === 'starting' ? 'กำลังเริ่ม' : run.state === 'stopping' ? 'กำลังหยุด' : run.state === 'error' ? 'เปิดไม่สำเร็จ' : 'พรีวิวในเครื่อง'}</span>
}

export function ProjectKind({ project }: { project: Project }) {
  const kind = kindFor(project)
  const Icon = kind.isApp ? Smartphone : Globe2
  return <span className={`project-kind kind-${kind.id}`} title={kind.detail}><Icon size={13} />{kind.label}</span>
}

export function Empty({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Layers size={28} strokeWidth={1.3} /></div><h3>{title}</h3><p>{detail}</p>{children}</div>
}

export function LaunchIcon({ busy }: { busy: boolean }) {
  return busy ? <span className="spinner" /> : <Play size={15} fill="currentColor" />
}
