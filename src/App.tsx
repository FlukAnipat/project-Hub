import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, CircleHelp, Code2,
  FolderOpen, FolderSearch, Globe2, Grid2X2, HardDrive, Layers, LayoutGrid, List, Smartphone,
  LoaderCircle, Pin, Plus, Search, Settings2, Sparkles,
  Terminal, X,
} from 'lucide-react'
import { api, connect, downloadApp, MIN_API_VERSION } from './api'
import { EMPTY_RUN, Empty, Modal, active } from './components'
import { ThemePicker } from './ThemePicker'
import { Editor } from './Editor'
import { Detail } from './Detail'
import { ProjectCard } from './ProjectCard'
import { useDepthEffect } from './useDepthEffect'
import { kindFor, needsModernServer, normalizeProjects, normalizeRuns } from './projectPresentation'
import type { Candidate, Draft, Project, Run } from './types'

type Filter = 'all' | 'pinned' | 'online' | 'local' | 'running' | 'mobile' | 'web'
const filters: { id: Filter; label: string; icon: typeof Layers }[] = [
  { id: 'all', label: 'โปรเจกต์ทั้งหมด', icon: LayoutGrid },
  { id: 'web', label: 'เว็บไซต์ทั้งหมด', icon: Globe2 },
  { id: 'mobile', label: 'แอปพลิเคชัน', icon: Smartphone },
  { id: 'pinned', label: 'ปักหมุดไว้', icon: Pin },
  { id: 'online', label: 'เว็บไซต์ออนไลน์', icon: Globe2 }, { id: 'local', label: 'โปรเจกต์ในเครื่อง', icon: HardDrive },
  { id: 'running', label: 'กำลังทำงาน', icon: Terminal },
]
const shortLabels: Record<Filter, string> = { all: 'ภาพรวม', web: 'เว็บไซต์', mobile: 'แอป', pinned: 'ปักหมุด', online: 'ออนไลน์', local: 'ในเครื่อง', running: 'กำลังเปิด' }

export default function App() {
  const heroDepthRef = useDepthEffect<HTMLElement>()
  const [projects, setProjects] = useState<Project[]>([])
  const [runs, setRuns] = useState<Record<string, Run>>({})
  const [loading, setLoading] = useState(true)
  const [connectionError, setConnectionError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState('pinned')
  const [view, setView] = useState('grid')
  const [editor, setEditor] = useState<{ initial: Partial<Project> | null } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [scan, setScan] = useState<Candidate[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState<string[]>([])
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)
  const [help, setHelp] = useState(false)
  const [actionMenu, setActionMenu] = useState<string | null>(null)
  const [serverVersion, setServerVersion] = useState<'unknown' | 'ready' | 'outdated'>('unknown')
  const [previewCheckSupported, setPreviewCheckSupported] = useState(false)
  const [downloadCheckSupported, setDownloadCheckSupported] = useState(false)
  const pendingTabs = useRef(new Map<string, { tab: Window; timeout: number; started: boolean }>())
  const operations = useRef(new Set<string>())
  const runtimeEpoch = useRef(0)
  const loadGeneration = useRef(0)

  const notify = (message: string, error = false) => setToast({ message, error })
  useEffect(() => {
    for (const [id, pending] of pendingTabs.current) {
      const run = runs[id]
      if (pending.tab.closed || run?.url || run?.state === 'error' || (pending.started && run?.state === 'stopped')) {
        window.clearTimeout(pending.timeout)
        pendingTabs.current.delete(id)
        if (pending.tab.closed) continue
        if (run?.url) pending.tab.location.replace(run.url)
        else {
          pending.tab.close()
          notify(run?.state === 'stopped' ? 'ยกเลิกแท็บรอ เนื่องจากโปรเจกต์หยุดแล้ว' : 'เปิดโปรเจกต์ไม่สำเร็จ ดูรายละเอียดจากหน้าโปรเจกต์ได้', run?.state !== 'stopped')
        }
      }
    }
  }, [runs])
  useEffect(() => () => {
    for (const pending of pendingTabs.current.values()) {
      window.clearTimeout(pending.timeout)
      pending.tab.close()
    }
    pendingTabs.current.clear()
  }, [])
  async function initialize() {
    const generation = ++loadGeneration.current
    setLoading(true); setConnectionError('')
    try {
      const session = await connect()
      if (generation !== loadGeneration.current) return
      setServerVersion((session.apiVersion || 0) >= MIN_API_VERSION ? 'ready' : 'outdated')
      setPreviewCheckSupported(Boolean(session.capabilities?.includes('preview-check')))
      setDownloadCheckSupported(Boolean(session.capabilities?.includes('artifact-check')))
      const [list, statuses] = await Promise.all([api<Project[]>('/projects'), api<Record<string, Run>>('/status')])
      if (generation !== loadGeneration.current) return
      setProjects(normalizeProjects(list)); setRuns(normalizeRuns(statuses))
    } catch (error) { if (generation === loadGeneration.current) setConnectionError((error as Error).message) }
    finally { if (generation === loadGeneration.current) setLoading(false) }
  }
  useEffect(() => { void initialize() }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 6000)
    return () => window.clearTimeout(timer)
  }, [toast])
  const hasActive = Object.values(runs).some(active)
  useEffect(() => {
    if (!hasActive) return
    let disposed = false
    let inFlight = false
    const timer = window.setInterval(async () => {
      if (inFlight) return
      inFlight = true
      const epoch = runtimeEpoch.current
      try {
        const statuses = normalizeRuns(await api<Record<string, Run>>('/status'))
        if (!disposed && epoch === runtimeEpoch.current) { setRuns(statuses); setConnectionError('') }
      } catch { if (!disposed) setConnectionError('การเชื่อมต่อ Hub ขาดหาย กรุณาตรวจสอบเซิร์ฟเวอร์แล้วลองใหม่') }
      finally { inFlight = false }
    }, 2000)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [hasActive])
  useEffect(() => {
    let disposed = false
    let inFlight = false
    async function refreshStatus() {
      if (document.hidden || inFlight || operations.current.size) return
      inFlight = true
      const epoch = runtimeEpoch.current
      try {
        const session = await connect()
        const statuses = normalizeRuns(await api('/status'))
        if (!disposed && epoch === runtimeEpoch.current) {
          setRuns(statuses); setConnectionError('')
          setServerVersion((session.apiVersion || 0) >= MIN_API_VERSION ? 'ready' : 'outdated')
          setPreviewCheckSupported(Boolean(session.capabilities?.includes('preview-check')))
          setDownloadCheckSupported(Boolean(session.capabilities?.includes('artifact-check')))
        }
      } catch { /* Keep the last known view; explicit retries show connection errors. */ }
      finally { inFlight = false }
    }
    const refresh = () => void refreshStatus()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { disposed = true; window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  useEffect(() => {
    if (!actionMenu) return
    const close = () => setActionMenu(null)
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    document.addEventListener('click', close)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', key) }
  }, [actionMenu])

  const counts = {
    all: projects.length, pinned: projects.filter(project => project.pinned).length,
    online: projects.filter(project => project.onlineUrl).length, local: projects.filter(project => project.directory).length,
    running: projects.filter(project => active(runs[project.id] || EMPTY_RUN)).length,
    mobile: projects.filter(project => kindFor(project).isApp).length,
    web: projects.filter(project => !kindFor(project).isApp).length,
  }
  const categories = [...new Set(projects.map(project => project.category))].sort()
  const visible = useMemo(() => {
    const term = query.toLocaleLowerCase()
    return projects.filter(project => {
      if (filter === 'pinned' && !project.pinned) return false
      if (filter === 'online' && !project.onlineUrl) return false
      if (filter === 'local' && !project.directory) return false
      if (filter === 'running' && !active(runs[project.id] || EMPTY_RUN)) return false
      if (filter === 'mobile' && !kindFor(project).isApp) return false
      if (filter === 'web' && kindFor(project).isApp) return false
      if (category && project.category !== category) return false
      return `${project.name} ${project.description} ${project.tags.join(' ')} ${project.category}`.toLocaleLowerCase().includes(term)
    }).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) : Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name))
  }, [projects, filter, category, query, sort, runs])
  const current = projects.find(project => project.id === selected)

  function navigate(next: Filter) { setFilter(next); setCategory(''); setQuery('') }
  async function save(input: Draft, id?: string) {
    const saved = await api<Project>(id ? `/projects/${id}` : '/projects', id ? 'PUT' : 'POST', input)
    const normalized = normalizeProjects([saved])[0]
    setProjects(old => id ? old.map(project => project.id === id ? normalized : project) : [...old, normalized])
    setEditor(null)
    notify(id ? 'บันทึกการเปลี่ยนแปลงแล้ว' : 'เพิ่มโปรเจกต์เรียบร้อยแล้ว')
  }
  async function pin(project: Project) {
    if (operations.current.has(project.id)) return
    if (needsModernServer(project) && serverVersion !== 'ready') { notify('โปรดรีสตาร์ต Hub เพื่อจัดการโปรเจกต์ชนิดนี้', true); return }
    operations.current.add(project.id)
    setBusy(old => [...old, project.id])
    try {
      const saved = await api<Project>(`/projects/${project.id}`, 'PUT', { ...project, pinned: !project.pinned })
      const normalized = normalizeProjects([saved])[0]
      setProjects(old => old.map(item => item.id === normalized.id ? normalized : item))
    } catch (error) { notify((error as Error).message, true) }
    finally { operations.current.delete(project.id); setBusy(old => old.filter(id => id !== project.id)) }
  }
  async function runtime(project: Project, action: 'start' | 'stop', showDetails = true) {
    if (operations.current.has(project.id)) return false
    if (action === 'start' && needsModernServer(project) && serverVersion !== 'ready') { notify('โปรดรีสตาร์ต Hub หนึ่งครั้งเพื่อเปิดเว็บตัวอย่างของโปรเจกต์นี้', true); return false }
    operations.current.add(project.id)
    const epoch = ++runtimeEpoch.current
    setBusy(old => [...old, project.id])
    try {
      const run = normalizeRuns({ [project.id]: await api<Run>(`/projects/${project.id}/${action}`, 'POST') })[project.id]
      setRuns(old => ({ ...old, [project.id]: run }))
      if (action === 'start' && showDetails) setSelected(project.id)
      if (action === 'start' && ['error', 'stopped'].includes(run.state)) { notify('โปรเจกต์หยุดก่อนที่เว็บจะพร้อมใช้งาน ดูรายละเอียดจาก log ได้', true); return false }
      notify(action === 'start' ? 'เริ่มโปรเจกต์แล้ว กำลังรอเซิร์ฟเวอร์พร้อมใช้งาน' : 'หยุดโปรเจกต์แล้ว')
      return true
    } catch (error) {
      try {
        const latest = normalizeRuns(await api('/status'))
        if (epoch === runtimeEpoch.current) setRuns(latest)
        const state = latest[project.id]?.state
        if (action === 'start' && state && ['running', 'starting'].includes(state)) {
          if (showDetails) setSelected(project.id)
          notify('โปรเจกต์เปิดอยู่แล้ว')
          return true
        }
        if (action === 'stop' && (!state || state === 'stopped')) { notify('โปรเจกต์หยุดแล้ว'); return true }
      } catch { /* Preserve the original actionable error. */ }
      notify((error as Error).message, true); return false
    }
    finally { operations.current.delete(project.id); setBusy(old => old.filter(id => id !== project.id)) }
  }
  async function openLocalTab(project: Project) {
    if (needsModernServer(project) && serverVersion !== 'ready') { notify('โปรดรีสตาร์ต Hub เพื่อใช้เว็บตัวอย่างนี้', true); return }
    const previous = pendingTabs.current.get(project.id)
    if (previous && !previous.tab.closed) { previous.tab.focus(); return }
    if (previous) { window.clearTimeout(previous.timeout); pendingTabs.current.delete(project.id) }
    const tab = window.open('about:blank', '_blank')
    if (!tab) { notify('เบราว์เซอร์บล็อกแท็บใหม่ กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง', true); return }
    tab.opener = null
    tab.document.title = project.name
    tab.document.documentElement.style.colorScheme = document.documentElement.dataset.theme || 'light'
    tab.document.body.style.cssText = 'font-family:system-ui,sans-serif;padding:48px;line-height:2;white-space:pre-line'
    tab.document.body.textContent = `${project.name}\nกำลังเตรียมโปรเจกต์… แท็บนี้จะเปิดให้อัตโนมัติเมื่อพร้อม`
    const timeout = window.setTimeout(() => {
      pendingTabs.current.delete(project.id)
      if (!tab.closed) tab.close()
      notify('โปรเจกต์ใช้เวลาเริ่มนานกว่าปกติ ดูความคืบหน้าจากหน้าโปรเจกต์ได้', true)
    }, 120000)
    pendingTabs.current.set(project.id, { tab, timeout, started: active(runs[project.id] || EMPTY_RUN) })
    const run = runs[project.id] || EMPTY_RUN
    if (active(run)) return
    if (!(await runtime(project, 'start', false))) {
      window.clearTimeout(timeout)
      pendingTabs.current.delete(project.id)
      if (!tab.closed) tab.close()
    } else { const pending = pendingTabs.current.get(project.id); if (pending) pending.started = true }
  }
  async function scanWorkspace() {
    setScanning(true)
    try { setScan(await api<Candidate[]>('/scan', 'POST')) }
    catch (error) { notify((error as Error).message, true) }
    finally { setScanning(false) }
  }
  async function download(project: Project) {
    if (operations.current.has(project.id)) return
    operations.current.add(project.id)
    setBusy(old => [...old, project.id])
    try { await downloadApp(project.id); notify('เริ่มดาวน์โหลด APK แล้ว') }
    catch (error) { notify((error as Error).message, true) }
    finally { operations.current.delete(project.id); setBusy(old => old.filter(id => id !== project.id)) }
  }

  return <div className="app-shell concept-launch">
    <aside className="launch-rail">
      <a className="launch-mark" href="#" aria-label="Project Hub หน้าแรก" onClick={event => { event.preventDefault(); navigate('all') }}><img src="/favicon.svg?v=launchpad" alt="" width="48" height="48" /></a>
      <nav className="launch-navigation" aria-label="เมนูหลัก">{filters.map(({ id, label, icon: Icon }) => <button key={id} className={`launch-nav-item ${filter === id ? 'launch-nav-active' : ''}`} onClick={() => navigate(id)} aria-label={`${label} ${counts[id]}`} aria-current={filter === id ? 'page' : undefined} title={label}><Icon size={21} strokeWidth={1.7} /><span>{shortLabels[id]}</span>{counts[id] > 0 && <small>{counts[id]}</small>}</button>)}</nav>
      <button className="launch-rail-help icon-button" aria-label="คู่มือการใช้งาน" onClick={() => setHelp(true)}><CircleHelp size={20} /></button>
    </aside>
    <div className="main-shell">
      <header className="launch-toolbar"><a className="launch-toolbar-brand" href="#" onClick={event => { event.preventDefault(); navigate('all') }}><img className="launch-mobile-brand" src="/favicon.svg?v=launchpad" alt="" width="38" height="38" />Launchpad<span>พื้นที่สำหรับสิ่งที่คุณสร้าง</span></a><div className="launch-toolbar-actions"><span className="launch-concept-number">YOUR CREATIVE SPACE</span><ThemePicker /><button className="icon-button" aria-label="เกี่ยวกับ Project Hub" onClick={() => setHelp(true)}><CircleHelp size={19} /></button><span className="launch-avatar" aria-hidden="true">F</span></div></header>
      <main>
        {serverVersion === 'outdated' && <div className="server-upgrade-banner" role="status"><CircleHelp size={20} /><div><strong>เซิร์ฟเวอร์ยังเป็นรุ่นเก่า</strong><p>หน้าเว็บอัปเดตแล้ว แต่ต้องปิด Hub เดิมแล้วเปิดใหม่หนึ่งครั้งเพื่อโหลดการแก้บั๊กปุ่ม พรีวิว และดาวน์โหลด APK การรีเฟรชหน้าอย่างเดียวยังไม่พอ ปุ่มที่ยังไม่รองรับจะถูกปิดไว้</p></div><button className="button secondary small-button" onClick={() => void initialize()}>ตรวจสอบอีกครั้ง</button></div>}
        <div className="launch-dashboard">
        <section className="page-heading launch-hero" ref={heroDepthRef}>
          <div className="launch-hero-copy"><div className="launch-eyebrow"><span /> YOUR DIGITAL WORKSPACE</div><h1>ทุกไอเดีย พร้อมเปิด<span>ไปต่อ.</span></h1><p>เลือกโปรเจกต์ที่อยากทำต่อ หรือเริ่มสร้างสิ่งใหม่วันนี้</p><button className="button primary add-main" onClick={() => setEditor({ initial: null })}><Plus size={17} /> เพิ่มโปรเจกต์ <ArrowUpRight size={15} /></button></div>
          <div className="launch-hero-art" aria-hidden="true"><div className="launch-art-tile art-tile-back"><Code2 size={34} /></div><div className="launch-art-tile art-tile-front"><Layers size={39} strokeWidth={1.4} /></div><span className="launch-art-dot dot-one" /><span className="launch-art-dot dot-two" /></div>
        </section>
        <section className="overview" aria-label="ภาพรวมโปรเจกต์">
          <button className={`stat-card ${filter === 'all' ? 'stat-current' : ''}`} onClick={() => navigate('all')}><div className="stat-icon stat-sage"><Layers size={20} strokeWidth={1.6} /></div><div><span>โปรเจกต์ทั้งหมด</span><strong>{String(counts.all).padStart(2, '0')}<small>projects</small></strong></div><ArrowUpRight size={18} className="stat-arrow" /></button>
          <button className={`stat-card ${filter === 'web' ? 'stat-current' : ''}`} onClick={() => navigate('web')}><div className="stat-icon stat-blue"><Globe2 size={20} strokeWidth={1.6} /></div><div><span>เว็บไซต์</span><strong>{String(counts.web).padStart(2, '0')}<small>websites</small></strong></div><span className="stat-indicator blue" /></button>
          <button className={`stat-card ${filter === 'mobile' ? 'stat-current' : ''}`} onClick={() => navigate('mobile')}><div className="stat-icon stat-peach"><Smartphone size={20} strokeWidth={1.6} /></div><div><span>แอปพลิเคชัน</span><strong>{String(counts.mobile).padStart(2, '0')}<small>applications</small></strong></div><span className="stat-indicator peach" /></button>
        </section>
        </div>
        <section className="project-section">
          <div className="section-title-row"><div className="section-title"><h2>{category || (filter === 'all' ? 'คลังโปรเจกต์ของคุณ' : filters.find(item => item.id === filter)?.label)}</h2><span>{visible.length}</span></div><button className="text-button scan-button" disabled={loading} aria-disabled={scanning} onClick={() => { if (!scanning) void scanWorkspace() }}>{scanning ? <LoaderCircle size={16} className="spin" /> : <FolderSearch size={16} />} ค้นหาโปรเจกต์ <ArrowUpRight size={14} /></button></div>
          <div className="filter-toolbar"><label className="search-box"><Search size={18} /><input aria-label="ค้นหาโปรเจกต์" value={query} onChange={event => setQuery(event.target.value)} placeholder="ค้นหาชื่อโปรเจกต์ หรือเทคโนโลยี…" />{query && <button className="icon-button" aria-label="ล้างคำค้นหา" onClick={() => setQuery('')}><X size={14} /></button>}</label><div className="filter-controls"><label className="select-wrap"><Settings2 size={15} /><select aria-label="กรองหมวดหมู่" value={category} onChange={event => setCategory(event.target.value)}><option value="">ทุกหมวดหมู่</option>{categories.map(item => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></label><label className="select-wrap sort-wrap"><select aria-label="เรียงโปรเจกต์" value={sort} onChange={event => setSort(event.target.value)}><option value="pinned">ปักหมุดก่อน</option><option value="recent">เพิ่มล่าสุด</option><option value="name">ชื่อ A–Z</option></select><ChevronDown size={13} /></label><div className="view-toggle"><button className={view === 'grid' ? 'selected' : ''} onClick={() => setView('grid')} aria-label="มุมมองการ์ด" aria-pressed={view === 'grid'}><LayoutGrid size={17} /></button><button className={view === 'list' ? 'selected' : ''} onClick={() => setView('list')} aria-label="มุมมองรายการ" aria-pressed={view === 'list'}><List size={18} /></button></div></div></div>
          {connectionError && <div className="error-box connection-error" role="alert">{connectionError}<button className="text-button" onClick={() => void initialize()}>ลองใหม่</button></div>}
          {loading ? <div className="project-grid">{[0, 1, 2].map(item => <div className="skeleton" key={item} />)}</div> :
            !visible.length ? <Empty title={query || category ? 'ยังไม่พบโปรเจกต์ที่ตรงกัน' : filter === 'running' ? 'ตอนนี้ยังไม่มีโปรเจกต์ที่เปิดอยู่' : filter === 'pinned' ? 'เก็บโปรเจกต์โปรดไว้ตรงนี้' : filter === 'online' ? 'เพิ่มเว็บไซต์แรกของคุณ' : 'เริ่มต้นพื้นที่สร้างสรรค์ของคุณ'} detail={query || category ? 'ลองเปลี่ยนคำค้นหา หรือเลือกหมวดหมู่อื่น' : filter === 'running' ? 'เปิดโปรเจกต์ในเครื่องจากการ์ด แล้วกลับมาดูสถานะได้ที่นี่' : 'เพิ่มโปรเจกต์ใหม่ หรือสแกนโฟลเดอร์เพื่อค้นหางานในเครื่อง'}><button className="button secondary" onClick={() => { if (query || category) { setQuery(''); setCategory('') } else setEditor({ initial: null }) }}>{query || category ? 'ล้างตัวกรอง' : 'เพิ่มโปรเจกต์'}</button></Empty> :
            <div className={`project-grid ${view === 'list' ? 'project-list' : ''}`}>
              {visible.map(project => <ProjectCard key={project.id} project={project} run={runs[project.id] || EMPTY_RUN}
                busy={busy.includes(project.id)} menuOpen={actionMenu === project.id} serverReady={serverVersion === 'ready'} downloadCheckSupported={downloadCheckSupported} onDownload={() => void download(project)}
                onPreview={() => { setSelected(project.id); setActionMenu(null) }}
                onPin={() => void pin(project)}
                onMenu={() => setActionMenu(actionMenu === project.id ? null : project.id)}
                onEdit={() => { setEditor({ initial: project }); setActionMenu(null) }}
                onDelete={() => { setDeleting(project); setActionMenu(null) }}
                onStart={() => void runtime(project, 'start')} onStop={() => void runtime(project, 'stop')}
                onNewTab={() => void openLocalTab(project)}
              />)}
              <button className="add-project-card" onClick={() => setEditor({ initial: null })}><span><Plus size={25} strokeWidth={1.3} /></span><strong>พื้นที่สำหรับไอเดียถัดไป</strong><p>โปรเจกต์ใหม่ของคุณเริ่มต้นที่นี่</p><small>เพิ่มโปรเจกต์ <ArrowRight size={14} /></small></button>
            </div>}
        </section>
        <footer className="page-footer"><span>MY LAUNCHPAD</span><span>Small ideas. Big possibilities. <span className="launch-footer-dot">●</span> MADE BY YOU</span></footer>
      </main>
    </div>
    {toast && <div className={`toast ${toast.error ? 'toast-error' : ''}`} role={toast.error ? 'alert' : 'status'}>{toast.error ? <CircleHelp size={18} /> : <Check size={18} />}<span>{toast.message}</span><button className="icon-button" aria-label="ปิดข้อความ" onClick={() => setToast(null)}><X size={16} /></button></div>}
    {editor && <Editor initial={editor.initial} serverReady={serverVersion === 'ready'} onClose={() => setEditor(null)} onSave={save} />}
    {current && !editor && !deleting && <Detail key={current.id} project={current} run={runs[current.id] || EMPTY_RUN} busy={busy.includes(current.id)} serverReady={serverVersion === 'ready'} previewCheckSupported={previewCheckSupported} downloadCheckSupported={downloadCheckSupported} onDownload={() => void download(current)} onClose={() => setSelected(null)} onStart={() => void runtime(current, 'start')} onStop={() => void runtime(current, 'stop')} onEdit={() => setEditor({ initial: current })} onDelete={() => setDeleting(current)} />}
    {deleting && <Modal title="นำโปรเจกต์ออกจากรายการ?" onClose={() => setDeleting(null)}><div className="confirm-content"><div className="delete-symbol"><FolderOpen size={26} /></div><h3>{deleting.name}</h3><p>นำออกจากคลังผลงานนี้เท่านั้น<br /><strong>ไม่กระทบโปรเจกต์ต้นฉบับ</strong></p>{active(runs[deleting.id] || EMPTY_RUN) && <div className="info-box">โปรเจกต์นี้กำลังทำงานอยู่ กรุณาหยุดก่อนนำออก</div>}<div className="modal-footer"><button className="button secondary" onClick={() => setDeleting(null)}>ยกเลิก</button><button className="button danger-button" disabled={busy.includes(deleting.id) || active(runs[deleting.id] || EMPTY_RUN)} onClick={async () => {
      const id = deleting.id
      setBusy(old => [...old, id])
      try { await api(`/projects/${id}`, 'DELETE'); setProjects(old => old.filter(project => project.id !== id)); if (selected === id) setSelected(null); setDeleting(null); notify('นำโปรเจกต์ออกจากรายการแล้ว') }
      catch (error) { notify((error as Error).message, true) }
      finally { setBusy(old => old.filter(item => item !== id)) }
    }}>นำออกจากรายการ</button></div></div></Modal>}
    {scan && <Modal title="ค้นพบโปรเจกต์" onClose={() => setScan(null)}><div className="scan-content"><p className="form-intro">เลือกผลงานที่อยากเพิ่มเข้าคอลเลกชัน</p>{scan.length ? <div className="scan-list">{scan.map(item => <div className="scan-item" key={item.directory || item.artifactPath}><span className="scan-folder"><Code2 size={20} /></span><div><strong>{projects.find(project => item.directory ? project.directory === item.directory : project.artifactPath === item.artifactPath)?.name || item.name}</strong><span className="scan-tags">{item.tags.join(' · ')}</span></div>{item.imported ? <span className="imported-label"><Check size={14} /> เพิ่มแล้ว</span> : <button className="button secondary small-button" onClick={() => { setScan(null); setEditor({ initial: { name: item.name, directory: item.directory, tags: item.tags, artifactPath: item.artifactPath, artifactName: item.artifactName, artifactSize: item.artifactSize, projectType: item.projectType, launchable: item.launchable, script: item.scripts.includes('dev') ? 'dev' : item.scripts[0] || 'preview' } }) }}><Plus size={14} /> เพิ่ม</button>}</div>)}</div> : <Empty title="ยังไม่พบโปรเจกต์ใหม่" detail="เพิ่มผลงานผ่านลิงก์เว็บไซต์ได้เช่นกัน" />}<div className="modal-footer"><button className="button primary" onClick={() => setScan(null)}>เรียบร้อย</button></div></div></Modal>}
    {help && <Modal title="เกี่ยวกับ Project Hub" onClose={() => setHelp(false)}><div className="help-content"><div className="help-hero"><span className="brand-icon"><Grid2X2 size={25} /></span><h3>Project Hub</h3><p>ทุกสิ่งที่คุณสร้าง ในที่เดียว</p></div><div className="help-section"><h4><Globe2 size={17} /> สำรวจผลงาน</h4><p>กดภาพปกเพื่อดูตัวอย่าง เลือกเปิดเว็บไซต์ออนไลน์หรือในเครื่องได้ตามโปรเจกต์ สลับขนาดหน้าจอเพื่อดูบนเดสก์ท็อปและมือถือ</p></div><div className="help-section"><h4><Sparkles size={17} /> ภาพพร้อมแสดง</h4><p>จัดภาพหน้าเว็บจริงและโลโก้ของผลงานที่มีให้แล้ว ไม่ต้องอัปโหลดเอง</p></div><div className="help-section"><h4><Pin size={17} /> เก็บสิ่งที่ชอบ</h4><p>ปักหมุดโปรเจกต์ที่เปิดบ่อย ค้นหาด้วยชื่อหรือเทคโนโลยี และจัดหมวดหมู่ให้หาเจอได้ง่าย</p></div><div className="help-section"><h4><Settings2 size={17} /> หน้าตาในแบบคุณ</h4><p>เลือกโหมดสว่าง มืด หรือตามระบบจากปุ่มด้านบน ระบบจะจำตัวเลือกไว้ให้</p></div></div></Modal>}
  </div>
}
