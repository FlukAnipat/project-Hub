import type { Project, Run } from './types'
import content from '../shared/project-content.json'

export function normalizeProjects(input: unknown): Project[] {
  if (!Array.isArray(input) || input.some(value => !value || typeof value.id !== 'string' || typeof value.name !== 'string')) throw new Error('ข้อมูลรายการโปรเจกต์ไม่ถูกต้อง กรุณาตรวจสอบเซิร์ฟเวอร์แล้วลองใหม่')
  return input.map(value => ({
    ...value, description: typeof value.description === 'string' ? value.description : '',
    directory: typeof value.directory === 'string' ? value.directory : '',
    onlineUrl: typeof value.onlineUrl === 'string' && /^https?:\/\//i.test(value.onlineUrl) ? value.onlineUrl : '',
    coverUrl: typeof value.coverUrl === 'string' ? value.coverUrl : '',
    iconUrl: typeof value.iconUrl === 'string' ? value.iconUrl : '',
    category: typeof value.category === 'string' ? value.category : 'ทั่วไป',
    tags: Array.isArray(value.tags) ? value.tags.filter((tag: unknown) => typeof tag === 'string') : [],
    color: ['sage', 'blue', 'peach', 'violet', 'rose', 'sand', 'mint'].includes(value.color) ? value.color : 'sage',
    pinned: value.pinned === true, script: typeof value.script === 'string' ? value.script : 'dev',
    port: Number.isInteger(value.port) ? value.port : null,
    framework: typeof value.framework === 'string' ? value.framework : 'unknown',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '1970-01-01T00:00:00.000Z',
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '1970-01-01T00:00:00.000Z',
  }))
}

export function normalizeRuns(input: unknown): Record<string, Run> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('ข้อมูลสถานะโปรเจกต์ไม่ถูกต้อง กรุณาตรวจสอบเซิร์ฟเวอร์แล้วลองใหม่')
  return Object.fromEntries(Object.entries(input).map(([id, value]) => {
    if (!value || typeof value !== 'object' || !('state' in value) || !['stopped', 'starting', 'running', 'stopping', 'error'].includes(String(value.state))) throw new Error('ข้อมูลสถานะโปรเจกต์ไม่ถูกต้อง กรุณาตรวจสอบเซิร์ฟเวอร์แล้วลองใหม่')
    const run = value as Run
    return [id, {
      state: run.state, logs: Array.isArray(run.logs) ? run.logs.filter(line => typeof line === 'string') : [],
      url: typeof run.url === 'string' && /^https?:\/\//i.test(run.url) ? run.url : null,
      port: Number.isInteger(run.port) ? run.port : undefined, canStop: run.canStop === true,
    }]
  }))
}

export function isCorruptedText(value: string) {
  const text = value.replace(/\s/g, '')
  return value.includes('\uFFFD') || (text.length >= 6 && (text.match(/\?/g)?.length || 0) / text.length > .5)
}

export function isHydroProject(project: Pick<Project, 'name' | 'directory'>) {
  return /^hydro\s*vision/i.test(project.name) || /(^|\/)flood_warning_651463053_web$/i.test(project.directory.replaceAll('\\', '/'))
}

export function descriptionFor(project: Project) {
  if (isHydroProject(project) && (!project.description || isCorruptedText(project.description))) return content.hydro.description
  return isCorruptedText(project.description) ? 'คำอธิบายนี้มีอักขระเสีย กรุณาแก้ไขรายละเอียด' : project.description || 'ยังไม่มีรายละเอียดโปรเจกต์'
}

export function kindFor(project: Project) {
  if (project.artifactPath) return { id: 'android', label: 'แอป Android', detail: project.directory && project.launchable !== false ? 'มี APK สำหรับ Android พร้อมเว็บตัวอย่างแยกต่างหาก เว็บตัวอย่างไม่ใช่การรัน APK' : 'มีไฟล์ APK สำหรับติดตั้งบน Android', isApp: true }
  if (project.framework === 'flutter') return { id: 'flutter', label: 'แอป Flutter', detail: project.launchable === false ? 'ยังไม่มีเว็บตัวอย่างพร้อมเปิด' : 'มีเว็บตัวอย่าง · ยังไม่มี APK ให้ดาวน์โหลด', isApp: true }
  if (project.projectType === 'mobile') return { id: 'mobile', label: 'แอปพลิเคชัน', detail: 'แอปที่มีเว็บตัวอย่างประกอบ', isApp: true }
  if (project.framework === 'static' && project.tags.includes('IoT')) return { id: 'dashboard', label: 'เว็บแดชบอร์ด IoT', detail: 'เปิดในเบราว์เซอร์ · ข้อมูลสดต้องเชื่อมต่ออุปกรณ์', isApp: false }
  if (/^(Balanz|Smart Expense)$/i.test(project.name) || project.tags.includes('PWA')) return { id: 'web', label: 'เว็บไซต์ / PWA', detail: 'เว็บแอปที่ติดตั้งทางลัดบนมือถือได้ แต่ไม่ใช่ไฟล์ APK', isApp: false }
  return { id: 'web', label: 'เว็บไซต์', detail: project.onlineUrl ? 'มีเว็บไซต์ออนไลน์ให้เปิดใช้งาน' : 'เว็บที่เปิดใช้งานจากเครื่องนี้', isApp: false }
}

export function needsModernServer(project: Project) {
  return Boolean(project.artifactPath) || ['static', 'flutter'].includes(project.framework)
}

export const hydroContent = content.hydro
