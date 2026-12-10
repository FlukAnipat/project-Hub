import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import http from 'node:http'
import { inspectProject } from './projects.mjs'

export async function portFree(port) {
  return new Promise(resolve => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

function reachable(port) {
  return new Promise(resolve => {
    const request = http.get({ host: '127.0.0.1', port, path: '/', agent: false }, response => {
      const ready = response.statusCode >= 200 && response.statusCode < 400
      response.destroy()
      resolve(ready)
    })
    request.setTimeout(1200, () => { request.destroy(); resolve(false) })
    request.once('error', () => resolve(false))
  })
}

export function createRuntime(workspace) {
  const runs = new Map()
  const pending = new Set()
  const cancelled = new Set()
  let starting = Promise.resolve()
  let shuttingDown = false
  async function status(id) {
    const run = runs.get(id)
    if (!run) return { state: 'stopped', logs: [], url: null }
    if (run.state === 'starting') {
      const ready = await reachable(run.port)
      if (run.state === 'starting') {
        if (ready) run.state = 'running'
        else if (Date.now() - run.startedAt > 120000) { run.state = 'error'; append(run, 'เว็บยังไม่พร้อมหลังรอ 2 นาที กรุณาดู log หรือหยุดแล้วลองใหม่') }
      }
    }
    return { state: run.state, logs: [...run.logs], url: run.state === 'running' ? `http://127.0.0.1:${run.port}` : null, port: run.port, canStop: !!run.child?.pid && run.child.exitCode === null }
  }
  const append = (run, data) => {
    const clean = String(data).replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/\r/g, '')
    run.logs.push(...clean.split('\n').filter(Boolean).map(line => line.slice(0, 2000)))
    run.logs = run.logs.slice(-150)
  }
  async function startOne(project) {
    if (shuttingDown) throw new Error('ระบบกำลังปิด')
    if (cancelled.has(project.id)) throw new Error('ยกเลิกการเริ่มโปรเจกต์แล้ว')
    const previous = runs.get(project.id)
    if (previous && ['starting', 'running', 'stopping'].includes(previous.state)) throw new Error('โปรเจกต์นี้กำลังทำงานอยู่')
    const info = await inspectProject(workspace, project.directory)
    const staticPreview = ['static', 'flutter'].includes(info.framework)
    if (staticPreview && !info.launchable) throw new Error('แอปนี้ยังไม่มีเว็บตัวอย่างที่ build แล้ว')
    if (!staticPreview && !info.scripts.includes(project.script)) throw new Error(`ไม่พบ npm script "${project.script}"`)
    if (!staticPreview && !existsSync(path.join(info.directory, 'node_modules'))) throw new Error('ยังไม่ได้ติดตั้ง dependencies กรุณารัน npm install ในโฟลเดอร์โปรเจกต์ก่อน')
    let port = info.framework === 'loot-craft' ? 5173 : project.port
    if (port && !(await portFree(port))) throw new Error(`พอร์ต ${port} ถูกใช้งานอยู่ — Hub จะไม่ปิดโปรเซสที่ไม่ได้เปิดเอง`)
    if (port && [...runs.values()].some(run => ['starting', 'running', 'stopping'].includes(run.state) && run.port === port)) throw new Error(`พอร์ต ${port} ถูกจองโดยโปรเจกต์ที่กำลังเริ่มอยู่`)
    if (info.framework === 'loot-craft' && !(await portFree(3001))) throw new Error('พอร์ต API 3001 ถูกใช้งานอยู่')
    if (!port) {
      if (info.framework === 'custom') throw new Error('โปรเจกต์นี้ใช้วิธีรันเฉพาะ กรุณาระบุพอร์ตที่ npm script ใช้ในหน้าแก้ไข')
      for (let candidate = 4400; candidate < 4500; candidate++) {
        if ([...runs.values()].some(run => ['starting', 'running', 'stopping'].includes(run.state) && run.port === candidate)) continue
        if (await portFree(candidate)) { port = candidate; break }
      }
    }
    if (!port) throw new Error('ไม่มีพอร์ตว่างในช่วง 4400–4499')
    const npmCli = process.env.HUB_NPM_CLI || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
    if (!staticPreview && !existsSync(npmCli)) throw new Error('ไม่พบ npm CLI ข้าง Node.js กรุณาตั้ง HUB_NPM_CLI ให้ชี้ไป npm-cli.js')
    const args = ['run', project.script]
    // Only recognized dev servers receive flags. Custom scripts retain their own contract.
    if (project.script === 'dev' && info.framework === 'vite') args.push('--', '--host', '127.0.0.1', '--port', String(port), '--strictPort')
    if (project.script === 'dev' && info.framework === 'next') args.push('--', '--hostname', '127.0.0.1', '--port', String(port))
    if (!staticPreview && project.script !== 'dev' && !project.port && info.framework !== 'loot-craft') throw new Error('กรุณากำหนดพอร์ตเมื่อเลือก script อื่นที่ไม่ใช่ dev')
    if (cancelled.has(project.id)) throw new Error('ยกเลิกการเริ่มโปรเจกต์แล้ว')
    const run = { state: 'starting', port, logs: [], child: null, requestedStop: false, startedAt: Date.now() }
    append(run, `เริ่ม ${project.name} · ${staticPreview ? 'web preview' : `npm run ${project.script}`} · port ${port}`)
    const launchArgs = staticPreview
      ? [fileURLToPath(new URL('./static-preview.mjs', import.meta.url)), info.previewRoot, info.previewEntry, String(port), ...(info.framework === 'flutter' ? ['--assets'] : [])]
      : [npmCli, ...args]
    const child = spawn(process.execPath, launchArgs, {
      cwd: info.directory, env: { ...process.env, PORT: String(port), BROWSER: 'none' },
      windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'],
    })
    run.child = child
    runs.set(project.id, run)
    child.stdout.on('data', data => append(run, data))
    child.stderr.on('data', data => append(run, data))
    child.on('error', error => { run.state = 'error'; append(run, error.message) })
    child.on('exit', code => {
      run.state = run.requestedStop || code === 0 ? 'stopped' : 'error'
      append(run, `โปรเซสสิ้นสุด (${code ?? 'signal'})`)
    })
    return status(project.id)
  }
  function start(project) {
    if (pending.has(project.id)) return Promise.reject(new Error('กำลังเริ่มโปรเจกต์นี้'))
    pending.add(project.id)
    const action = starting.then(() => startOne(project))
    starting = action.catch(() => {})
    return action.finally(() => { pending.delete(project.id); cancelled.delete(project.id) })
  }
  async function stop(id) {
    if (pending.has(id)) cancelled.add(id)
    const run = runs.get(id)
    if (!run?.child?.pid || run.child.exitCode !== null) return status(id)
    if (run.state === 'stopping') return status(id)
    run.requestedStop = true
    run.state = 'stopping'
    await new Promise((resolve, reject) => {
      if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/PID', String(run.child.pid), '/T', '/F'], { windowsHide: true })
        killer.on('error', error => {
          run.requestedStop = false
          run.state = run.child.exitCode === null ? 'running' : 'stopped'
          append(run, `หยุดโปรเซสไม่สำเร็จ: ${error.message}`)
          reject(error)
        })
        killer.on('exit', code => {
          if (code !== 0 && run.child.exitCode === null) {
            run.requestedStop = false
            run.state = 'running'
            append(run, 'หยุดโปรเซสไม่สำเร็จ กรุณาตรวจสอบ Task Manager')
            reject(new Error('หยุดโปรเซสไม่สำเร็จ'))
          } else resolve()
        })
      } else {
        try { process.kill(-run.child.pid, 'SIGTERM'); resolve() }
        catch (error) { if (error.code === 'ESRCH') resolve(); else reject(error) }
      }
    })
    run.state = 'stopped'
    append(run, 'หยุดโปรเจกต์แล้ว')
    return status(id)
  }
  return {
    start, stop, status,
    isActive: id => pending.has(id) || ['starting', 'running', 'stopping'].includes(runs.get(id)?.state),
    all: async () => Object.fromEntries(await Promise.all([...runs.keys()].map(async id => [id, await status(id)]))),
    close: async () => { shuttingDown = true; await starting; await Promise.allSettled([...runs.keys()].map(stop)) },
  }
}
