import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises'
import { createStore } from './store.mjs'
import { inspectProject, scanProjects, validateProject, safeArtifact } from './projects.mjs'
import { createRuntime } from './runtime.mjs'
import { projectVisuals } from './visuals.mjs'
import { onlineProjects } from './online-projects.mjs'
import { candidateInput, newProjectPresets } from './new-projects.mjs'
import { repairProjectMetadata } from './text-integrity.mjs'
import content from '../shared/project-content.json' with { type: 'json' }
import { checkPreview } from './preview-check.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const workspace = path.resolve(process.env.HUB_WORKSPACE || path.join(root, '..'))
const port = Number(process.env.HUB_PORT || 4310)
const store = createStore(process.env.HUB_DATA_DIR || path.join(root, 'data'))
const mediaDirectory = path.join(process.env.HUB_DATA_DIR || path.join(root, 'data'), 'media')
const runtime = createRuntime(workspace)
const token = randomBytes(32).toString('hex')
const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, '127.0.0.1:4311', 'localhost:4311'])
const allowedOrigins = new Set([...allowedHosts].map(host => `http://${host}`))

const presets = {
  arcana: { name: 'Arcana', description: 'พื้นที่แห่งการค้นหาตัวเอง ผ่านศาสตร์แห่งดวงดาวและไพ่', color: 'violet', category: 'Lifestyle', pinned: true },
  balanz: { name: 'Balanz', description: 'ดูแลสมดุลสุขภาพ อาหาร และกิจกรรมในแต่ละวัน', color: 'blue', category: 'Health & fitness', pinned: true },
  'birthday-site': { name: 'Happy Birthday, JJ', description: 'ของขวัญเล็ก ๆ ในรูปแบบเว็บไซต์ สำหรับวันพิเศษ', color: 'rose', category: 'Personal' },
  'loot-craft': { name: 'Loot & Craft', description: 'ออกผจญภัย ล่าผู้พิทักษ์ และคราฟอุปกรณ์ในโลกแฟนตาซี', color: 'sand', category: 'Game' },
  portfolio: { name: 'Portfolio', description: 'เรื่องราว ผลงาน และตัวตนของผมในพื้นที่เดียว', color: 'sage', category: 'Personal' },
  'smart-expense': { name: 'Smart Expense', description: 'จัดการรายรับ–รายจ่าย เปลี่ยนเรื่องเงินให้เห็นภาพง่ายขึ้น', color: 'peach', category: 'Finance', pinned: true },
  syncspace: { name: 'SyncSpace', description: 'พื้นที่ดู YouTube ไปพร้อมกัน แม้จะอยู่คนละที่', color: 'mint', category: 'Social' },
  flood_warning_651463053_web: { name: 'Hydro Vision Plus', description: content.hydro.description, color: 'blue', category: 'IoT & monitoring', onlineUrl: 'https://crru-flood-warning.com/' },
}

if (!store.initialized()) {
  const found = await scanProjects(workspace, root)
  for (const item of found) {
    store.save({ ...validateProject({
      ...candidateInput(item), ...presets[item.packageName],
      onlineUrl: onlineProjects[item.packageName] || '',
      ...projectVisuals(item.packageName, path.join(root, 'public')),
    }), framework: item.framework, launchable: item.launchable, projectType: item.projectType, artifactName: item.artifactName, artifactSize: item.artifactSize })
  }
  store.markInitialized()
}

// One-time enrichment only: later user edits or intentionally cleared pictures stay untouched.
if (!store.hasMigration('project-visuals-v1')) {
  for (const project of store.list()) {
    if (!project.directory) continue
    try {
      const info = await inspectProject(workspace, project.directory)
      const visuals = projectVisuals(info.packageName, path.join(root, 'public'))
      if ((!project.coverUrl && visuals.coverUrl) || (!project.iconUrl && visuals.iconUrl)) {
        store.save({ ...project, coverUrl: project.coverUrl || visuals.coverUrl || '', iconUrl: project.iconUrl || visuals.iconUrl || '' })
      }
    } catch { /* Missing projects remain editable, not silently removed. */ }
  }
  store.markMigration('project-visuals-v1')
}

if (!store.hasMigration('production-links-v1')) {
  for (const project of store.list()) {
    if (project.onlineUrl || !project.directory) continue
    try {
      const info = await inspectProject(workspace, project.directory)
      const onlineUrl = onlineProjects[info.packageName]
      if (onlineUrl) store.save({ ...project, onlineUrl })
    } catch { /* Keep disconnected entries and user-configured links untouched. */ }
  }
  store.markMigration('production-links-v1')
}

if (!store.hasMigration('native-and-static-projects-v1')) {
  const found = await scanProjects(workspace, root)
  for (const item of found) {
    if (!newProjectPresets[item.packageName]) continue
    const existing = store.list().find(project => (item.directory && project.directory?.toLowerCase() === item.directory.toLowerCase()) || (item.artifactPath && project.artifactPath === item.artifactPath))
    if (existing) continue
    store.save({
      ...validateProject({ ...candidateInput(item), ...projectVisuals(item.packageName, path.join(root, 'public')) }),
      framework: item.framework, launchable: item.launchable, projectType: item.projectType,
      artifactName: item.artifactName, artifactSize: item.artifactSize,
    })
  }
  store.markMigration('native-and-static-projects-v1')
}

if (!store.hasMigration('utf8-and-types-v1')) {
  for (const project of store.list()) {
    const repaired = repairProjectMetadata(project)
    if (JSON.stringify(repaired) !== JSON.stringify(project)) store.save(repaired)
  }
  store.markMigration('utf8-and-types-v1')
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(JSON.stringify(data))
}

async function body(req, maxSize = 64 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxSize) throw new Error('ข้อมูลมีขนาดใหญ่เกินไป')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}') }
  catch { throw new Error('รูปแบบ JSON ไม่ถูกต้อง') }
}

async function normalized(input, existing = null) {
  const project = validateProject(input)
  // Editing a title/pin must not fail just because a disconnected project moved.
  // Execution and downloading still revalidate the original paths every time.
  const configUnchanged = existing && ['directory', 'artifactPath', 'script', 'port'].every(key => (existing[key] ?? (key === 'port' ? null : '')) === project[key])
  if (configUnchanged) return { ...existing, ...project }
  if (project.artifactPath) Object.assign(project, await safeArtifact(workspace, project.artifactPath))
  if (project.directory) {
    const info = await inspectProject(workspace, project.directory)
    if (!['static', 'flutter'].includes(info.framework) && !info.scripts.includes(project.script)) throw new Error(`ไม่พบ npm script "${project.script}" ในโปรเจกต์`)
    project.directory = info.directory
    project.framework = info.framework
    project.launchable = info.launchable
    project.projectType = project.artifactPath ? 'mobile' : info.projectType
    if (['static', 'flutter'].includes(info.framework)) project.script = 'preview'
    if (info.framework === 'loot-craft' && project.port !== null && project.port !== 5173) throw new Error('Loot & Craft ใช้พอร์ต 5173 ตาม script เดิม กรุณาเว้นว่างหรือใส่ 5173')
  } else { project.framework = project.artifactPath ? 'android' : 'online'; project.projectType = project.artifactPath ? 'mobile' : 'web'; project.launchable = false }
  return project
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
}

const server = http.createServer(async (req, res) => {
  // No public interface, CORS, foreign Host or foreign Origin: this API can execute trusted local npm scripts.
  if (!allowedHosts.has(req.headers.host) || (req.headers.origin && !allowedOrigins.has(req.headers.origin))) {
    return json(res, 403, { error: 'อนุญาตเฉพาะการใช้งานจาก Project Hub ในเครื่องนี้' })
  }
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  const url = new URL(req.url, `http://127.0.0.1:${port}`)
  try {
    if (url.pathname.startsWith('/api/')) {
      if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' })
      const readOnly = ['GET', 'HEAD'].includes(req.method)
      if (!readOnly && req.headers['x-hub-token'] !== token) return json(res, 403, { error: 'กรุณารีเฟรชหน้าแล้วลองใหม่อีกครั้ง', code: 'SESSION_EXPIRED' })
      if (!readOnly && !req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'ต้องใช้ application/json' })
      if (req.method === 'GET' && url.pathname === '/api/session') return json(res, 200, { token, workspace, apiVersion: 3, capabilities: ['android-download', 'static-preview', 'flutter-preview', 'utf8-metadata', 'preview-check', 'artifact-check'] })
      if (req.method === 'GET' && url.pathname === '/api/projects') return json(res, 200, store.list())
      if (req.method === 'GET' && url.pathname === '/api/status') return json(res, 200, await runtime.all())
      if (req.method === 'POST' && url.pathname === '/api/media') {
        const input = await body(req, 5 * 1024 * 1024)
        if (typeof input.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(input.data)) throw new Error('รูปแบบไฟล์ภาพไม่ถูกต้อง')
        const buffer = Buffer.from(input.data, 'base64')
        if (!buffer.length || buffer.length > 3 * 1024 * 1024) throw new Error('ภาพต้องมีขนาดไม่เกิน 3 MB')
        const isPng = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        const isJpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
        const isWebp = buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP'
        const extension = isPng ? 'png' : isJpeg ? 'jpg' : isWebp ? 'webp' : null
        if (!extension) throw new Error('รองรับเฉพาะภาพ PNG, JPEG และ WebP')
        await mkdir(mediaDirectory, { recursive: true })
        const filename = `${randomUUID()}.${extension}`
        await writeFile(path.join(mediaDirectory, filename), buffer, { flag: 'wx' })
        return json(res, 201, { url: `/media/${filename}` })
      }
      if (req.method === 'GET' && url.pathname === '/api/export') {
        res.setHeader('Content-Disposition', 'attachment; filename="project-hub-backup.json"')
        return json(res, 200, { version: 1, exportedAt: new Date().toISOString(), projects: store.list() })
      }
      if (req.method === 'POST' && url.pathname === '/api/scan') {
        const existing = new Set(store.list().flatMap(project => [project.directory?.toLowerCase(), project.artifactPath?.toLowerCase()].filter(Boolean)))
        const found = await scanProjects(workspace, root)
        return json(res, 200, found.map(item => ({ ...item, ...newProjectPresets[item.packageName], imported: !!((item.directory && existing.has(item.directory.toLowerCase())) || (item.artifactPath && existing.has(item.artifactPath.toLowerCase()))) })))
      }
      if (req.method === 'POST' && url.pathname === '/api/inspect') {
        const input = await body(req)
        return json(res, 200, await inspectProject(workspace, input.directory))
      }
      if (req.method === 'POST' && url.pathname === '/api/projects') {
        const input = await normalized(await body(req))
        if (input.directory && store.list().some(project => project.directory.toLowerCase() === input.directory.toLowerCase())) throw new Error('โฟลเดอร์นี้อยู่ในรายการแล้ว')
        if (input.artifactPath && store.list().some(project => project.artifactPath?.toLowerCase() === input.artifactPath.toLowerCase())) throw new Error('ไฟล์แอปนี้อยู่ในรายการแล้ว')
        return json(res, 201, store.save(input))
      }
      const match = url.pathname.match(/^\/api\/projects\/([\w-]+)(?:\/(start|stop|logs|download|preview))?$/)
      if (match) {
        const [, id, action] = match
        const existing = store.get(id)
        if (!existing) return json(res, 404, { error: 'ไม่พบโปรเจกต์นี้' })
        if (req.method === 'GET' && action === 'preview') {
          const source = url.searchParams.get('source')
          if (!['online', 'local'].includes(source)) return json(res, 400, { error: 'กรุณาเลือกแหล่งเว็บตัวอย่าง' })
          const target = source === 'online' ? existing.onlineUrl : (await runtime.status(id)).url
          if (!target) return json(res, 200, { available: false, embeddable: false, reason: 'กรุณาเริ่มเว็บตัวอย่างก่อน', status: null })
          return json(res, 200, await checkPreview(target, `http://${req.headers.host}`))
        }
        if (readOnly && action === 'download') {
          if (!existing.artifactPath) return json(res, 404, { error: 'โปรเจกต์นี้ยังไม่มีไฟล์แอป' })
          const artifact = await safeArtifact(workspace, existing.artifactPath)
          res.writeHead(200, {
            'Content-Type': 'application/vnd.android.package-archive',
            'Content-Disposition': `attachment; filename="application.apk"; filename*=UTF-8''${encodeURIComponent(artifact.artifactName)}`,
            'Content-Length': artifact.artifactSize, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
          })
          if (req.method === 'HEAD') return res.end()
          const stream = createReadStream(artifact.artifactPath)
          stream.on('error', () => res.destroy())
          res.on('close', () => stream.destroy())
          return stream.pipe(res)
        }
        if (req.method === 'GET' && action === 'logs') return json(res, 200, await runtime.status(id))
        if (req.method === 'POST' && action === 'start') {
          if (!existing.directory) throw new Error('โปรเจกต์นี้ไม่มีโฟลเดอร์ในเครื่อง')
          return json(res, 200, await runtime.start(existing))
        }
        if (req.method === 'POST' && action === 'stop') return json(res, 200, await runtime.stop(id))
        if (!action && req.method === 'PUT') {
          const input = await normalized(await body(req), existing)
          const configChanged = ['directory', 'script', 'port'].some(key => existing[key] !== input[key])
          if (configChanged && runtime.isActive(id)) throw new Error('หยุดโปรเจกต์ก่อนเปลี่ยนค่าการรัน')
          if (input.directory && store.list().some(project => project.id !== id && project.directory.toLowerCase() === input.directory.toLowerCase())) throw new Error('โฟลเดอร์นี้อยู่ในรายการแล้ว')
          if (input.artifactPath && store.list().some(project => project.id !== id && project.artifactPath?.toLowerCase() === input.artifactPath.toLowerCase())) throw new Error('ไฟล์แอปนี้อยู่ในรายการแล้ว')
          return json(res, 200, store.save({ ...existing, ...input }))
        }
        if (!action && req.method === 'DELETE') {
          if (runtime.isActive(id)) throw new Error('หยุดโปรเจกต์ก่อนนำออกจากรายการ')
          store.remove(id)
          return json(res, 200, { ok: true })
        }
      }
      return json(res, 404, { error: 'ไม่พบ API นี้' })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' })
    if (url.pathname.startsWith('/media/')) {
      if (!/^\/media\/[\da-f-]+\.(png|jpg|webp)$/.test(url.pathname)) return json(res, 404, { error: 'ไม่พบภาพ' })
      const filename = path.join(mediaDirectory, path.basename(url.pathname))
      let content
      try { content = await readFile(filename) } catch { return json(res, 404, { error: 'ไม่พบภาพ' }) }
      res.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' })
      return res.end(req.method === 'HEAD' ? undefined : content)
    }
    const dist = path.join(root, 'dist')
    const requested = path.resolve(dist, `.${decodeURIComponent(url.pathname)}`)
    if (requested !== dist && !requested.startsWith(dist + path.sep)) return json(res, 403, { error: 'Forbidden' })
    let filename = requested
    try { if (!(await stat(filename)).isFile()) filename = path.join(dist, 'index.html') }
    catch {
      if (path.extname(requested)) return json(res, 404, { error: 'ไม่พบไฟล์ที่ร้องขอ' })
      filename = path.join(dist, 'index.html')
    }
    let content
    try { content = await readFile(filename) }
    catch {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('กรุณารัน npm run build ก่อน หรือใช้โหมดพัฒนาที่ http://127.0.0.1:4311')
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(filename)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': filename.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
    })
    res.end(req.method === 'HEAD' ? undefined : content)
  } catch (error) {
    console.error(error.message)
    if (!res.headersSent) json(res, 400, { error: error.message || 'เกิดข้อผิดพลาด' })
    else res.end()
  }
})

server.listen(port, '127.0.0.1', () => console.log(`Project Hub → http://127.0.0.1:${port}\nWorkspace: ${workspace}`))
server.on('error', async error => { console.error(error.message); await runtime.close(); store.close(); process.exitCode = 1 })
let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  server.close()
  await runtime.close()
  store.close()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
process.on('message', async message => {
  if (message === 'shutdown') { await shutdown(); if (process.connected) process.disconnect() }
})
