import { readFile, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { isCorruptedText } from './text-integrity.mjs'

const ignored = new Set(['node_modules', '.git', '.next', '.next-dev', '.dart_tool', 'build', 'dist', 'data', '.github', 'public', 'src', 'test-results', 'assets', 'android', 'ios', 'linux', 'windows', 'macos', 'lib', 'logs', 'firmware'])

async function exists(filename) { try { return (await stat(filename)).isFile() } catch { return false } }

export async function safeArtifact(workspace, input) {
  if (typeof input !== 'string' || !input.trim()) throw new Error('ไม่พบไฟล์แอป')
  const root = await realpath(workspace)
  const filename = await realpath(path.resolve(root, input))
  const relative = path.relative(root, filename)
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || path.extname(filename).toLowerCase() !== '.apk') throw new Error('เลือกได้เฉพาะไฟล์ APK ภายใน workspace')
  const info = await stat(filename)
  if (!info.isFile()) throw new Error('ไม่พบไฟล์แอป')
  return { artifactPath: filename, artifactName: path.basename(filename), artifactSize: info.size }
}

export async function safeDirectory(workspace, input) {
  if (typeof input !== 'string' || !input.trim()) throw new Error('กรุณาระบุโฟลเดอร์โปรเจกต์')
  const root = await realpath(workspace)
  const directory = await realpath(path.resolve(root, input))
  const relative = path.relative(root, directory)
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
    throw new Error('เลือกได้เฉพาะโปรเจกต์ภายใน workspace')
  }
  if (!(await stat(directory)).isDirectory()) throw new Error('พาธนี้ไม่ใช่โฟลเดอร์')
  return directory
}

export async function inspectProject(workspace, input) {
  const directory = await safeDirectory(workspace, input)
  if (!(await exists(path.join(directory, 'package.json')))) {
    if (await exists(path.join(directory, 'pubspec.yaml'))) {
      const pubspec = await readFile(path.join(directory, 'pubspec.yaml'), 'utf8')
      const launchable = await exists(path.join(directory, 'build/web/index.html'))
      const previewRoot = launchable ? await safeDirectory(workspace, path.join(directory, 'build/web')) : path.join(directory, 'build/web')
      return { directory, framework: 'flutter', tags: ['Flutter', 'Dart', 'Android'], scripts: ['preview'], packageName: pubspec.match(/^name:\s*([\w-]+)/m)?.[1] || path.basename(directory), projectType: 'mobile', launchable, previewRoot, previewEntry: 'index.html' }
    }
    for (const entry of ['index.html', 'dashboard.html']) {
      if (!(await exists(path.join(directory, entry)))) continue
      const html = await readFile(path.join(directory, entry), 'utf8')
      const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim()
      const packageName = entry === 'dashboard.html' ? path.basename(path.dirname(directory)).toLowerCase() : (title || path.basename(directory)).toLowerCase().replace(/[^a-z0-9]+/g, '-')
      return { directory, framework: 'static', tags: ['HTML', 'JavaScript', ...(entry === 'dashboard.html' ? ['IoT'] : [])], scripts: ['preview'], packageName, projectType: 'web', launchable: true, previewRoot: directory, previewEntry: entry }
    }
    throw new Error('ยังไม่พบโปรเจกต์ที่รองรับ')
  }
  const pkg = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'))
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const framework = deps.next ? 'next' : deps.vite ? 'vite' : 'custom'
  const special = pkg.name === 'loot-craft' && pkg.scripts?.dev?.includes('tools/dev.mjs')
  return {
    directory,
    framework: special ? 'loot-craft' : framework,
    tags: [deps.next ? 'Next.js' : deps.react ? 'React' : 'Node.js', deps.typescript && 'TypeScript',
      deps['@supabase/supabase-js'] && 'Supabase', deps.vite && 'Vite'].filter(Boolean),
    scripts: Object.keys(pkg.scripts || {}).filter(key => /^[\w:-]+$/.test(key)),
    packageName: pkg.name || path.basename(directory),
    projectType: 'web',
    launchable: true,
  }
}

export async function scanProjects(workspace, self) {
  const found = []
  async function visit(directory, depth) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.apk') {
        const artifact = await safeArtifact(workspace, path.join(directory, entry.name))
        found.push({ ...artifact, name: path.parse(entry.name).name, packageName: path.parse(entry.name).name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), directory: '', framework: 'android', projectType: 'mobile', launchable: false, tags: ['Android', 'APK'], scripts: [] })
        continue
      }
      if (!entry.isDirectory() || entry.isSymbolicLink() || ignored.has(entry.name) || entry.name.startsWith('.')) continue
      const full = path.join(directory, entry.name)
      if (path.resolve(full).toLowerCase() === path.resolve(self).toLowerCase()) continue
      try {
        const project = await inspectProject(workspace, full)
        found.push({ ...project, name: entry.name })
      } catch {
        if (depth < 1) await visit(full, depth + 1).catch(() => {})
      }
    }
  }
  await visit(workspace, 0)
  const merged = []
  for (const item of found.filter(item => !item.artifactPath)) {
    const artifact = found.find(candidate => candidate.artifactPath && candidate.packageName === item.packageName)
    merged.push(artifact ? { ...item, artifactPath: artifact.artifactPath, artifactName: artifact.artifactName, artifactSize: artifact.artifactSize, projectType: 'mobile', tags: [...new Set([...item.tags, 'Android', 'APK'])] } : item)
  }
  merged.push(...found.filter(item => item.artifactPath && !merged.some(project => project.artifactPath === item.artifactPath)))
  return merged.sort((a, b) => a.name.localeCompare(b.name))
}

export function validateProject(input) {
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : ''
  const name = text(input.name, 100)
  if (!name) throw new Error('กรุณาใส่ชื่อโปรเจกต์')
  for (const value of [name, text(input.description, 1000), text(input.category, 60), ...(Array.isArray(input.tags) ? input.tags : [])]) {
    if (isCorruptedText(value)) throw new Error('พบข้อความเสียหรือเครื่องหมายคำถามผิดปกติ กรุณาใส่ข้อความใหม่')
  }
  const onlineUrl = text(input.onlineUrl, 2000)
  const coverUrl = text(input.coverUrl, 2000)
  const iconUrl = text(input.iconUrl, 2000)
  for (const value of [onlineUrl, coverUrl, iconUrl]) {
    if (!value) continue
    if (value !== onlineUrl && /^\/(?:project-covers|media)\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp|svg|ico)$/.test(value)) continue
    let url
    try { url = new URL(value) } catch { throw new Error('URL ไม่ถูกต้อง กรุณาใช้ https:// หรือ http://') }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('ใช้ได้เฉพาะ URL แบบ http:// หรือ https:// ที่ไม่มีรหัสผ่าน')
  }
  const directory = text(input.directory, 1000)
  const artifactPath = text(input.artifactPath, 1000)
  if (!onlineUrl && !directory && !artifactPath) throw new Error('เพิ่มเว็บไซต์ โปรเจกต์ หรือไฟล์แอปอย่างน้อยหนึ่งอย่าง')
  const script = text(input.script, 100) || 'dev'
  if (!/^[\w:-]+$/.test(script)) throw new Error('ชื่อ npm script ไม่ถูกต้อง')
  const port = input.port === '' || input.port == null ? null : Number(input.port)
  if (port !== null && (!Number.isInteger(port) || port < 1024 || port > 65535 || [4310, 4311].includes(port))) throw new Error('เลือกพอร์ต 1024–65535 ที่ไม่ใช่ 4310 หรือ 4311')
  return {
    name, description: text(input.description, 1000), onlineUrl, coverUrl, iconUrl, directory, script, port, artifactPath,
    category: text(input.category, 60) || 'Web application',
    tags: Array.isArray(input.tags) ? [...new Set(input.tags.map(tag => text(tag, 30)).filter(Boolean))].slice(0, 8) : [],
    color: ['sage', 'blue', 'peach', 'violet', 'rose', 'sand', 'mint'].includes(input.color) ? input.color : 'sage',
    pinned: Boolean(input.pinned),
  }
}
