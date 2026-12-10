import { useRef, useState } from 'react'
import { Check, ChevronDown, FolderSearch, Globe2, HardDrive, ImagePlus, LoaderCircle, Plus, Sparkles } from 'lucide-react'
import { api } from './api'
import { Cover, Modal } from './components'
import { projectVisuals } from './projectVisuals'
import type { Candidate, Color, Draft, Project } from './types'
import { isCorruptedText } from './projectPresentation'

const colors: Color[] = ['sage', 'blue', 'peach', 'violet', 'rose', 'sand', 'mint']
export const blank: Draft = {
  name: '', description: '', directory: '', onlineUrl: '', coverUrl: '', iconUrl: '', category: 'Web application',
  tags: [], color: 'sage', pinned: false, script: 'dev', port: null,
}

export function Editor({ initial, serverReady = true, onClose, onSave }: {
  initial: Partial<Project> | null; serverReady?: boolean; onClose: () => void; onSave: (input: Draft, id?: string) => Promise<void>
}) {
  const [draft, setDraft] = useState<Draft>({ ...blank, ...initial })
  const [tags, setTags] = useState((initial?.tags || []).join(', '))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [candidates, setCandidates] = useState<Candidate[] | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const saving = useRef(false)
  const supported = serverReady || (!draft.artifactPath && !['static', 'flutter'].includes(initial?.framework || '') && draft.projectType !== 'mobile')
  const change = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(old => ({ ...old, [key]: value }))
  const visuals = projectVisuals(draft)

  async function upload(file: File | undefined, field: 'coverUrl' | 'iconUrl') {
    if (!file) return
    setError('')
    if (file.size > 3 * 1024 * 1024) { setError('เลือกภาพขนาดไม่เกิน 3 MB'); return }
    setUploading(field)
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = () => reject(new Error('อ่านภาพไม่สำเร็จ'))
        reader.readAsDataURL(file)
      })
      const media = await api<{ url: string }>('/media', 'POST', { data })
      change(field, media.url)
    } catch (error) { setError((error as Error).message) }
    finally { setUploading(null) }
  }

  async function findProjects() {
    setScanning(true); setError('')
    try { setCandidates(await api<Candidate[]>('/scan', 'POST')) }
    catch { setError('ค้นหาโปรเจกต์ไม่สำเร็จ กรุณาลองอีกครั้ง') }
    finally { setScanning(false) }
  }

  return <Modal title={initial?.id ? 'แก้ไขโปรเจกต์' : 'เพิ่มโปรเจกต์ใหม่'} onClose={() => { if (!busy && !uploading) onClose() }}>
    <form className="editor" onSubmit={async event => {
      event.preventDefault()
      if (saving.current || uploading || !supported) return
      if ([draft.name, draft.description, draft.category].some(isCorruptedText)) { setError('พบข้อความเสียหรือเครื่องหมายคำถามผิดปกติ กรุณาใส่ข้อความใหม่'); return }
      saving.current = true; setBusy(true); setError('')
      try { await onSave({ ...draft, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean) }, initial?.id) }
      catch (error) { setError((error as Error).message); setBusy(false) }
      finally { saving.current = false }
    }}>
      <fieldset className="editor-fields" disabled={busy}>
      <p className="form-intro">รายละเอียดผลงานของคุณ พร้อมเลือกเปิดออนไลน์หรือในเครื่อง</p>
      <div className="editor-preview"><Cover project={draft} small />
        <div><span className="field-label">สีประจำโปรเจกต์</span><div className="swatches">{colors.map(color =>
          <button type="button" key={color} className={`swatch swatch-${color} ${draft.color === color ? 'selected' : ''}`} aria-label={`สี ${color}`} aria-pressed={draft.color === color} onClick={() => change('color', color)}>{draft.color === color && <Check size={14} />}</button>)}</div></div>
      </div>
      {visuals.coverUrl && <p className="curated-image-note"><Sparkles size={14} /> เตรียมภาพโปรเจกต์ให้แล้ว พร้อมแสดงบนการ์ด</p>}
      <label>ชื่อโปรเจกต์ <span className="required">*</span><input required maxLength={100} placeholder="เช่น My next big idea" value={draft.name} onChange={event => change('name', event.target.value)} /></label>
      <label>รายละเอียด<textarea rows={2} maxLength={1000} placeholder="โปรเจกต์นี้เกี่ยวกับอะไร?" value={draft.description} onChange={event => change('description', event.target.value)} /></label>
      <div className="field-grid"><label>หมวดหมู่<input value={draft.category} maxLength={60} onChange={event => change('category', event.target.value)} /></label><label>แท็ก <span className="optional">(คั่นด้วย ,)</span><input value={tags} maxLength={300} placeholder="React, Supabase" onChange={event => setTags(event.target.value)} /></label></div>
      <div className="form-section-label"><Globe2 size={16} /> เปิดเว็บไซต์</div>
      <label>ลิงก์เว็บไซต์<input type="url" placeholder="https://your-project.vercel.app" value={draft.onlineUrl} onChange={event => change('onlineUrl', event.target.value)} /></label>
      <div className="project-connection">
        <div><HardDrive size={17} /><span>{draft.artifactPath ? 'เชื่อมต่อไฟล์แอปแล้ว' : draft.directory ? 'เชื่อมต่อโปรเจกต์ในเครื่องแล้ว' : 'เลือกเปิดโปรเจกต์ในเครื่องได้ด้วย'}</span>{(draft.directory || draft.artifactPath) && <Check size={14} />}</div>
        <button type="button" className="button secondary small-button" disabled={scanning || busy} onClick={findProjects}>{scanning ? <LoaderCircle size={14} className="spin" /> : <FolderSearch size={14} />}{draft.directory || draft.artifactPath ? 'เปลี่ยนโปรเจกต์' : 'เลือกโปรเจกต์'}</button>
      </div>
      {candidates && <label className="candidate-picker">เลือกโปรเจกต์<select aria-label="เลือกโปรเจกต์ในเครื่อง" value={draft.directory || draft.artifactPath || ''} onChange={event => {
        const candidate = candidates.find(item => (item.directory || item.artifactPath) === event.target.value)
        setDraft(old => ({ ...old, directory: candidate?.directory || '', artifactPath: candidate?.artifactPath || '', artifactName: candidate?.artifactName, artifactSize: candidate?.artifactSize, projectType: candidate?.projectType, launchable: candidate?.launchable, name: old.name || candidate?.name || '', script: candidate?.scripts.includes('dev') ? 'dev' : candidate?.scripts[0] || 'preview' }))
        if (!tags && candidate) setTags(candidate.tags.join(', '))
      }}><option value="">ไม่เชื่อมต่อ</option>{candidates.filter(item => !item.imported || (item.directory || item.artifactPath) === (initial?.directory || initial?.artifactPath)).map(item => <option key={item.directory || item.artifactPath} value={item.directory || item.artifactPath}>{(item.directory || item.artifactPath) === (initial?.directory || initial?.artifactPath) ? initial?.name || item.name : item.name}</option>)}</select>{!candidates.length && <span className="optional">ยังไม่พบโปรเจกต์ที่เพิ่มได้</span>}</label>}
      {draft.directory && draft.projectType !== 'mobile' && <details className="editor-disclosure">
        <summary>ตัวเลือกการเปิดเพิ่มเติม <ChevronDown size={14} /></summary>
        <div className="field-grid">
          <label>npm script<input value={draft.script} pattern="[\w:\-]+" onChange={event => change('script', event.target.value)} placeholder="dev" required /></label>
          <label>พอร์ต <span className="optional">(อัตโนมัติ)</span><input type="number" min={1024} max={65535} value={draft.port ?? ''} placeholder="อัตโนมัติ" onChange={event => change('port', event.target.value ? Number(event.target.value) : null)} /></label>
        </div>
      </details>}
      <details className="editor-disclosure">
        <summary><span><ImagePlus size={15} /> เปลี่ยนภาพ <span className="optional">(ไม่จำเป็น)</span></span><ChevronDown size={14} /></summary>
        <div className="custom-image-options">{(['coverUrl', 'iconUrl'] as const).map(field => <div className="image-choice" key={field}>
          <span>{field === 'coverUrl' ? 'ภาพปก' : 'โลโก้'}</span>
          {visuals[field] && <img src={visuals[field]} alt={field === 'coverUrl' ? 'ภาพปกที่เลือก' : 'โลโก้ที่เลือก'} />}
          <label className="image-upload-control"><ImagePlus size={15} /><span>{!serverReady ? 'ต้องรีสตาร์ต Hub' : uploading === field ? 'กำลังอัปโหลด…' : 'เปลี่ยนรูป'}</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label={field === 'coverUrl' ? 'อัปโหลดรูปปก' : 'อัปโหลดโลโก้'} disabled={!!uploading || busy || !serverReady} onChange={event => { void upload(event.target.files?.[0], field); event.target.value = '' }} /></label>
        </div>)}</div>
      </details>
      <label className="checkbox-label"><input type="checkbox" checked={draft.pinned} onChange={event => change('pinned', event.target.checked)} /> ปักหมุดโปรเจกต์นี้</label>
      </fieldset>
      {!supported && <div className="info-box">เซิร์ฟเวอร์ที่เปิดอยู่ยังเป็นรุ่นเก่า กรุณารีสตาร์ต Hub ก่อนแก้ไขโปรเจกต์ชนิดนี้</div>}
      {error && <div className="error-box" role="alert">{error}</div>}
      <footer className="modal-footer"><button type="button" className="button secondary" disabled={busy || !!uploading} onClick={onClose}>ยกเลิก</button><button className="button primary" disabled={busy || !!uploading || !supported}>{busy ? <LoaderCircle size={16} className="spin" /> : <Plus size={16} />}{initial?.id ? 'บันทึกการเปลี่ยนแปลง' : 'เพิ่มโปรเจกต์'}</button></footer>
    </form>
  </Modal>
}
