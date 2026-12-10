import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Download, ExternalLink, Globe2, HardDrive, Info, LoaderCircle, Monitor, Pencil, Play, RotateCw, Smartphone, Square, Terminal, Trash2 } from 'lucide-react'
import { api } from './api'
import { Cover, Modal, ProjectKind, active, statusText } from './components'
import type { Project, Run } from './types'
import { canPreviewProject } from './types'
import { descriptionFor, hydroContent, isHydroProject, kindFor, needsModernServer } from './projectPresentation'

type Props = {
  project: Project; run: Run; busy: boolean; serverReady?: boolean; previewCheckSupported?: boolean; downloadCheckSupported?: boolean; onDownload?: () => void
  onClose: () => void; onStart: () => void; onStop: () => void; onEdit: () => void; onDelete: () => void
}

export function Detail({ project, run, busy, serverReady = true, previewCheckSupported = false, downloadCheckSupported = false, onDownload, onClose, onStart, onStop, onEdit, onDelete }: Props) {
  const [tab, setTab] = useState<'online' | 'local'>(project.onlineUrl ? 'online' : 'local')
  const [device, setDevice] = useState('desktop')
  const [preview, setPreview] = useState(false)
  const [checking, setChecking] = useState(false)
  const [loadingFrame, setLoadingFrame] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [revision, setRevision] = useState(0)
  const [logs, setLogs] = useState(false)
  const requestId = useRef(0)
  const url = tab === 'online' ? project.onlineUrl : run.url
  const launchable = canPreviewProject(project)
  const supported = serverReady || !needsModernServer(project)
  const kind = kindFor(project)

  useEffect(() => {
    requestId.current++
    setPreview(false); setChecking(false); setLoadingFrame(false); setPreviewError('')
    return () => { requestId.current++ }
  }, [url, tab])

  useEffect(() => {
    if (!preview || !loadingFrame) return
    const timer = window.setTimeout(() => {
      setLoadingFrame(false); setPreview(false)
      setPreviewError('เว็บตัวอย่างโหลดนานกว่าปกติ ลองเปิดในแท็บใหม่เพื่อใช้งานโดยตรง')
    }, 20000)
    return () => window.clearTimeout(timer)
  }, [preview, loadingFrame, revision])

  async function showPreview() {
    if (!url || checking) return
    const id = ++requestId.current
    setChecking(true); setPreviewError(''); setPreview(false)
    try {
      if (previewCheckSupported) {
        const result = await api<{ available: boolean; embeddable: boolean; reason: string }>(`/projects/${project.id}/preview?source=${tab}`)
        if (id !== requestId.current) return
        if (!result.available || !result.embeddable) { setPreviewError(result.reason); return }
      } else if (/smart-expense-taupe\.vercel\.app/i.test(url) || /smart\s*expense/i.test(project.name)) {
        setPreviewError('เว็บไซต์นี้ป้องกันการฝังหน้าเพื่อความปลอดภัย กรุณาเปิดในแท็บใหม่')
        return
      }
      if (id !== requestId.current) return
      setLoadingFrame(true); setPreview(true); setRevision(value => value + 1)
    } catch (error) { if (id === requestId.current) setPreviewError((error as Error).message) }
    finally { if (id === requestId.current) setChecking(false) }
  }

  return <Modal title={project.name} onClose={onClose} wide>
    <div className="detail-info">
      <div><div className="detail-type-row"><ProjectKind project={project} /><span className="eyebrow">{project.category}</span></div><p>{descriptionFor(project)}</p><p className="project-platform-note">{kind.detail}</p><div className="tags">{project.tags.map(tag => <span key={tag}>{tag}</span>)}</div></div>
      <div className="detail-actions"><button className="button secondary" disabled={busy} onClick={onEdit}><Pencil size={15} /> แก้ไข</button><button className="icon-button danger" disabled={busy} aria-label="นำโปรเจกต์ออกจากรายการ" onClick={onDelete}><Trash2 size={17} /></button></div>
    </div>
    {isHydroProject(project) && <section className="project-explanation" aria-label="เกี่ยวกับ Hydro Vision Plus"><h3>Hydro Vision Plus ทำอะไร?</h3><ul>{hydroContent.features.map(feature => <li key={feature}>{feature}</li>)}</ul><p>{hydroContent.note}</p></section>}
    {project.artifactPath && <div className="app-download-panel"><div><Smartphone size={22} /><span><strong>ไฟล์ติดตั้งแอป Android</strong><small>{project.artifactSize ? `${(project.artifactSize / 1024 / 1024).toFixed(1)} MB · ` : ''}ติดตั้งบน Android ไม่ใช่การเปิดเว็บไซต์</small></span></div>{serverReady ? <a className="button primary" href={`/api/projects/${project.id}/download`} download aria-disabled={busy} onClick={event => { if (busy || downloadCheckSupported) event.preventDefault(); if (!busy && downloadCheckSupported) onDownload?.() }}><Download size={16} /> ดาวน์โหลด APK</a> : <button className="button secondary" disabled>รีสตาร์ต Hub เพื่อดาวน์โหลด</button>}</div>}
    {!supported && <div className="detail-server-notice info-box"><Info size={16} /><span>เซิร์ฟเวอร์ที่เปิดอยู่ยังไม่รองรับเว็บตัวอย่างนี้ กรุณาปิด Hub เดิมแล้วเปิดใหม่หนึ่งครั้ง</span></div>}
    {(project.onlineUrl || launchable) && <div className="preview-toolbar">
      <div className="segmented">
        {project.onlineUrl && <button className={tab === 'online' ? 'selected' : ''} onClick={() => setTab('online')}><Globe2 size={15} /> ออนไลน์</button>}
        {launchable && <button className={tab === 'local' ? 'selected' : ''} onClick={() => setTab('local')}><HardDrive size={15} />{kind.isApp ? 'เว็บตัวอย่าง' : 'ในเครื่อง'}</button>}
      </div>
      <div className="device-options">
        <button className={`icon-button ${device === 'desktop' ? 'selected' : ''}`} aria-label="พรีวิว Desktop" aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}><Monitor size={17} /></button>
        <button className={`icon-button ${device === 'mobile' ? 'selected' : ''}`} aria-label="พรีวิว Mobile" aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}><Smartphone size={17} /></button>
        {preview && <button className="icon-button" aria-label="โหลดพรีวิวใหม่" onClick={() => void showPreview()}><RotateCw size={16} /></button>}
        {url && <a className="button secondary small-button" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> เปิดแท็บใหม่</a>}
      </div>
    </div>}
    <div className={`preview-stage ${device === 'mobile' ? 'mobile-preview' : ''}`}>
      {preview && url ? <>
        {loadingFrame && <div className="frame-loading" role="status"><LoaderCircle size={20} className="spin" /> กำลังโหลดเว็บตัวอย่าง…</div>}
        <iframe key={`${url}-${revision}`} title={`ตัวอย่าง ${project.name}`} src={url}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-downloads"
          allow="fullscreen; microphone; clipboard-write" referrerPolicy="no-referrer"
          onLoad={() => setLoadingFrame(false)}
          onError={() => { setLoadingFrame(false); setPreview(false); setPreviewError('โหลดเว็บตัวอย่างไม่สำเร็จ กรุณาเปิดในแท็บใหม่') }} />
      </> : <div className="preview-placeholder"><Cover project={project} />
        <div className="preview-placeholder-content">
          <div className="preview-emblem">{kind.isApp ? <Smartphone size={26} /> : tab === 'online' ? <Globe2 size={26} /> : <HardDrive size={26} />}</div>
          <h3>{!launchable && !project.onlineUrl ? project.name : tab === 'online' ? 'เปิดเว็บไซต์จริงของโปรเจกต์' : run.state === 'running' ? 'เว็บตัวอย่างพร้อมเปิดแล้ว' : run.state === 'starting' ? 'กำลังเตรียมโปรเจกต์…' : kind.isApp ? 'เว็บตัวอย่างประกอบแอป' : 'เปิดเว็บไซต์จากเครื่องนี้'}</h3>
          <p>{!launchable && !project.onlineUrl ? 'ไฟล์ APK ต้องติดตั้งบน Android ไม่สามารถรันภายในหน้าเว็บได้' : tab === 'online' ? 'เปิดแท็บใหม่เพื่อใช้งานครบทุกฟังก์ชัน หรือทดลองพรีวิวในหน้านี้' : run.state === 'starting' ? 'กำลังรอให้เว็บตอบกลับพร้อมใช้งานจริง' : kind.isApp ? 'นี่คือเว็บตัวอย่าง ไม่ใช่ตัวแอป Android ฟังก์ชันอุปกรณ์อาจต้องเปิดแท็บใหม่' : 'เริ่มเว็บแล้วเลือกดูตัวอย่างหรือเปิดแท็บใหม่ได้'}</p>
          {previewError && <div className="preview-error" role="alert"><Info size={16} /><span>{previewError}</span></div>}
          {url ? <div className="preview-primary-actions"><a className="button primary" href={url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> เปิดเว็บไซต์ในแท็บใหม่</a><button className="button secondary" disabled={checking} onClick={() => void showPreview()}>{checking ? <LoaderCircle size={15} className="spin" /> : <Play size={15} />} {checking ? 'กำลังตรวจสอบ…' : 'ดูตัวอย่าง'}</button></div> :
            launchable ? <button className="button primary" disabled={busy || active(run) || !supported} onClick={onStart}>{busy || run.state === 'starting' ? <span className="spinner" /> : <Play size={15} />}{!supported ? 'ต้องรีสตาร์ต Hub' : run.state === 'starting' ? 'กำลังเริ่ม…' : 'เริ่มโปรเจกต์'}</button> : null}
        </div>
      </div>}
    </div>
    {preview && <p className="preview-note"><Info size={14} /> การล็อกอิน กล้อง เสียง หรือ Bluetooth อาจถูกจำกัดในพรีวิว ให้ใช้ “เปิดแท็บใหม่” หากกดฟังก์ชันแล้วใช้งานไม่ได้</p>}
    {tab === 'local' && launchable && <div className="local-panel">
      <div className="runtime-row"><span className={`runtime-dot ${run.state}`} /><span>{statusText(run)}</span><div className="runtime-buttons"><button className="button secondary small-button" onClick={() => setLogs(value => !value)}><Terminal size={14} /> {logs ? 'ซ่อน log' : 'ดู log'}</button>{active(run) && <button className="button secondary small-button" disabled={busy || run.state === 'stopping'} onClick={onStop}><Square size={12} fill="currentColor" /> หยุด</button>}</div></div>
      {logs && <pre className="logs" role="log" aria-label="โปรเจกต์ log">{run.logs.length ? run.logs.join('\n').replace(/\b[A-Za-z]:\\[^\r\n]*/g, '[ซ่อนรายละเอียดภายใน]').replace(/\/(?:Users|home|var|tmp)\/[^\s"'<>]+/g, '[ซ่อนรายละเอียดภายใน]') : 'ยังไม่มี log — กดเริ่มโปรเจกต์เพื่อดูความคืบหน้า'}</pre>}
      {run.state === 'error' && !logs && <button className="text-button danger" onClick={() => setLogs(true)}>เปิดไม่สำเร็จ — ดูรายละเอียดใน log <ArrowUpRight size={14} /></button>}
    </div>}
  </Modal>
}
