import { ArrowUpRight, Download, ExternalLink, Globe2, MoreHorizontal, Pin, Square } from 'lucide-react'
import { Cover, LaunchIcon, ProjectKind, RunBadge, active } from './components'
import { canPreviewProject, type Project, type Run } from './types'
import { projectVisuals } from './projectVisuals'
import { descriptionFor, kindFor, needsModernServer } from './projectPresentation'
import { useDepthEffect } from './useDepthEffect'

type Props = {
  project: Project; run: Run; busy: boolean; menuOpen: boolean; serverReady: boolean; downloadCheckSupported: boolean; onDownload: () => void
  onPreview: () => void; onPin: () => void; onMenu: () => void; onEdit: () => void
  onDelete: () => void; onStart: () => void; onStop: () => void; onNewTab: () => void
}

export function ProjectCard({ project, run, busy, menuOpen, serverReady, downloadCheckSupported, onDownload, onPreview, onPin, onMenu, onEdit, onDelete, onStart, onStop, onNewTab }: Props) {
  const visuals = projectVisuals(project)
  const kind = kindFor(project)
  const canLocal = canPreviewProject(project)
  const supported = serverReady || !needsModernServer(project)
  const newTabUrl = project.onlineUrl || run.url
  const depthRef = useDepthEffect<HTMLElement>(busy || menuOpen)
  return <article ref={depthRef} className={`project-card project-tone-${project.color} ${menuOpen ? 'card-menu-open' : ''}`}>
    <div className="launch-card-head"><button className="launch-app-emblem" aria-label={`รายละเอียด ${project.name}`} onClick={onPreview}><span aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</span>{visuals.iconUrl && <img className="project-app-icon" key={visuals.iconUrl} src={visuals.iconUrl} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = 'none' }} />}</button><div className="card-type-row"><ProjectKind project={project} /><span>{project.artifactPath ? 'พร้อมไฟล์ APK' : kind.isApp && canLocal ? 'มีเว็บตัวอย่าง' : project.onlineUrl ? 'เปิดเว็บออนไลน์ได้' : 'พรีวิวจากเครื่องนี้'}</span></div></div>
    <button className="cover-button" aria-label={`ดูตัวอย่าง ${project.name}`} onClick={onPreview}><Cover project={project} /><span className="launch-screen-label">ดูหน้าจอจริง <ArrowUpRight size={13} /></span></button>
    <div className="card-body">
      <div className="card-title-row">
        <button className="project-title" onClick={onPreview}>{project.name}</button>
        <div className="card-top-actions">
          <button className={`icon-button pin-button ${project.pinned ? 'is-pinned' : ''}`} disabled={busy || !supported} title={!supported ? 'รีสตาร์ต Hub เพื่อจัดการโปรเจกต์ชนิดนี้' : undefined} aria-label={`${project.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} ${project.name}`} aria-pressed={project.pinned} onClick={onPin}><Pin size={15} fill={project.pinned ? 'currentColor' : 'none'} /></button>
          <div className="menu-anchor">
            <button className="icon-button" aria-label={`ตัวเลือก ${project.name}`} aria-expanded={menuOpen} onClick={event => { event.stopPropagation(); onMenu() }}><MoreHorizontal size={18} /></button>
            {menuOpen && <div className="dropdown-menu"><button disabled={busy} onClick={onEdit}>แก้ไขโปรเจกต์</button><button onClick={onPreview}>ดูรายละเอียด</button><button className="danger" disabled={busy} onClick={onDelete}>นำออกจากรายการ</button></div>}
          </div>
        </div>
      </div>
      <p className="card-description">{descriptionFor(project)}</p>
      <div className="tags">{project.tags.slice(0, 3).map(tag => <span key={tag}>{tag}</span>)}{project.tags.length > 3 && <span>+{project.tags.length - 3}</span>}</div>
      <div className="card-footer">
        <div className="card-status">{project.onlineUrl && <span className="online-badge" title="มีลิงก์เว็บไซต์ออนไลน์ ไม่ใช่ผลตรวจ uptime"><span /> เว็บออนไลน์</span>}{canLocal && <RunBadge run={run} />}</div>
        <div className="card-launch">
          {project.onlineUrl && <a href={project.onlineUrl} target="_blank" rel="noreferrer" className={`card-open ${canLocal ? 'source-online' : ''}`} title="เปิดเว็บออนไลน์"><Globe2 size={13} /><span>{canLocal ? 'ออนไลน์' : 'เปิดเว็บไซต์'}</span><ArrowUpRight size={12} /></a>}
          {active(run) ? <><button className="icon-button" aria-label={`หยุด ${project.name}`} disabled={busy || run.state === 'stopping'} onClick={onStop}><Square size={13} /></button><button className="card-open" onClick={onPreview}>ดูโปรเจกต์ <ArrowUpRight size={14} /></button></> :
            canLocal && <button className="card-open" disabled={busy || !supported} title={!supported ? 'รีสตาร์ต Hub เพื่อเปิดเว็บตัวอย่างนี้' : undefined} onClick={onStart}><LaunchIcon busy={busy} />{project.onlineUrl ? 'ในเครื่อง' : kind.isApp ? 'เว็บตัวอย่าง' : 'เปิดในเครื่อง'}</button>}
          {project.artifactPath && (serverReady ? <a className="card-download" href={`/api/projects/${project.id}/download`} download aria-disabled={busy} aria-label={`ดาวน์โหลด ${project.name} APK`} onClick={event => { if (busy || downloadCheckSupported) event.preventDefault(); if (!busy && downloadCheckSupported) onDownload() }}><Download size={13} /> APK</a> : <button className="card-download" disabled title="รีสตาร์ต Hub เพื่อใช้การดาวน์โหลด"><Download size={13} /> APK</button>)}
        </div>
      </div>
      <div className="card-new-tab-row">{newTabUrl ?
        <a className="card-new-tab" href={newTabUrl} target="_blank" rel="noreferrer" aria-label={`เปิด ${project.name} ในแท็บใหม่`}><ExternalLink size={14} />{kind.isApp && !project.onlineUrl ? 'เปิดเว็บตัวอย่างในแท็บใหม่' : 'เปิดเว็บไซต์ในแท็บใหม่'}<ArrowUpRight size={13} /></a> :
        <button className="card-new-tab" disabled={busy || run.state === 'stopping' || (canLocal && !supported)} onClick={canLocal ? onNewTab : onPreview} aria-label={canLocal ? `เปิด ${project.name} ในแท็บใหม่` : `รายละเอียดแอป ${project.name}`}><ExternalLink size={14} />{canLocal ? kind.isApp ? 'เปิดเว็บตัวอย่างในแท็บใหม่' : 'เปิดเว็บในแท็บใหม่' : 'ดูรายละเอียดแอป'}<ArrowUpRight size={13} /></button>
      }</div>
    </div>
  </article>
}
