let token = ''
export const MIN_API_VERSION = 3
export type Session = { token: string; workspace?: string; apiVersion?: number; capabilities?: string[] }

async function request<T>(path: string, method: string, data: unknown, retry: boolean): Promise<T> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 20000)
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'X-Hub-Token': token } : {}) },
      body: method !== 'GET' ? JSON.stringify(data ?? {}) : undefined,
      signal: controller.signal,
    })
  } catch {
    window.clearTimeout(timeout)
    throw new Error(controller.signal.aborted ? 'เซิร์ฟเวอร์ตอบกลับนานเกินไป กรุณาลองใหม่' : 'เชื่อมต่อ Hub ไม่ได้ กรุณาตรวจสอบว่าเซิร์ฟเวอร์ยังเปิดอยู่')
  }
  let result
  try { result = await response.json() }
  catch { throw new Error(controller.signal.aborted ? 'เซิร์ฟเวอร์ตอบกลับนานเกินไป กรุณาลองใหม่' : 'เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง กรุณารีสตาร์ต Hub แล้วลองใหม่') }
  finally { window.clearTimeout(timeout) }
  if (!response.ok) {
    const payload = result && typeof result === 'object' ? result : {}
    // A rejected session-token check happens before any write, so retry once is safe.
    if (retry && response.status === 403 && payload.code === 'SESSION_EXPIRED') {
      await connect()
      return request<T>(path, method, data, false)
    }
    const message = String(payload.error || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้')
    if (/\b(?:ENOENT|EACCES|EPERM|ENOTDIR)\b/.test(message)) throw new Error('ไม่สามารถเข้าถึงโปรเจกต์นี้ได้ กรุณาตรวจสอบการเชื่อมต่อ')
    throw new Error(message.replace(/\b[A-Za-z]:\\[^\r\n]*/g, '[ซ่อนรายละเอียดภายใน]').replace(/\/(?:Users|home|var|tmp)\/[^\s"'<>]+/g, '[ซ่อนรายละเอียดภายใน]'))
  }
  return result as T
}

export function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  return request<T>(path, method, data, path !== '/session')
}

export async function connect() {
  const session = await request<Session>('/session', 'GET', undefined, false)
  if (!session || typeof session.token !== 'string') throw new Error('ไม่สามารถเริ่มเซสชันได้ กรุณารีสตาร์ต Hub')
  token = session.token
  return session
}

export async function downloadApp(id: string) {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 10000)
  let response: Response
  try { response = await fetch(`/api/projects/${id}/download`, { method: 'HEAD', signal: controller.signal }) }
  catch { throw new Error('เชื่อมต่อ Hub ไม่ได้ กรุณาลองดาวน์โหลดอีกครั้ง') }
  finally { window.clearTimeout(timeout) }
  if (!response.ok) throw new Error('ไม่พบไฟล์ APK หรือยังอ่านไฟล์ไม่ได้ กรุณาตรวจสอบไฟล์แอปก่อนดาวน์โหลด')
  if (!response.headers.get('content-type')?.includes('application/vnd.android.package-archive')) throw new Error('ไฟล์ตอบกลับไม่ใช่ APK จึงยกเลิกการดาวน์โหลด')
  const link = document.createElement('a')
  link.href = `/api/projects/${id}/download`
  link.download = ''
  document.body.appendChild(link)
  link.click()
  link.remove()
}
