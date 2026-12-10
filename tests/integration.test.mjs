import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, writeFile, rm, rename } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { portFree } from '../server/runtime.mjs'

async function allocatePort() {
  const server = net.createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}
async function eventually(check, attempts = 100) {
  for (let index = 0; index < attempts; index++) {
    try { const result = await check(); if (result) return result } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('Timed out waiting for test process')
}

test('API CRUD, security, scanner and managed npm process lifecycle', { timeout: 45000 }, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'hub-api-'))
  const workspace = path.join(temp, 'workspace')
  const projectDirectory = path.join(workspace, 'test app with spaces')
  await mkdir(path.join(projectDirectory, 'node_modules'), { recursive: true })
  await writeFile(path.join(projectDirectory, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { dev: 'node web.mjs' } }))
  await writeFile(path.join(projectDirectory, 'web.mjs'), `
    import http from 'node:http';
    const server = http.createServer((req, res) => res.end('fixture healthy'));
    server.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('Fixture ready'));
    process.on('SIGTERM', () => server.close());
  `)
  const port = await allocatePort()
  const app = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, HUB_WORKSPACE: workspace, HUB_DATA_DIR: path.join(temp, 'data'), HUB_PORT: String(port) },
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  })
  let output = ''
  app.stdout.on('data', data => { output += data })
  app.stderr.on('data', data => { output += data })
  const base = `http://127.0.0.1:${port}`
  let token = ''
  const request = async (endpoint, method = 'GET', data, extraHeaders = {}) => {
    const response = await fetch(base + endpoint, { method, headers: {
      'Content-Type': 'application/json', 'X-Hub-Token': token, ...extraHeaders,
    }, ...(method !== 'GET' ? { body: JSON.stringify(data || {}) } : {}) })
    return { status: response.status, data: await response.json() }
  }
  let appPort
  try {
    const session = await eventually(async () => {
      if (app.exitCode !== null) throw new Error(output)
      const result = await request('/api/session')
      return result.status === 200 && result.data
    })
    token = session.token
    assert.equal(session.workspace, workspace)
    assert.equal((await request('/api/projects', 'GET', undefined, { Origin: 'https://evil.example' })).status, 403)
    assert.equal((await request('/api/projects', 'POST', { name: 'Bad', onlineUrl: 'https://example.com' }, { 'X-Hub-Token': 'bad' })).status, 403)
    assert.equal((await request('/api/projects', 'POST', { name: 'Bad', onlineUrl: 'javascript:alert(1)' })).status, 400)
    assert.equal((await request('/api/projects', 'POST', { name: 'Escape', directory: temp })).status, 400)
    const apk = path.join(workspace, 'download.apk')
    await writeFile(apk, Buffer.from('PK-test-application'))
    const android = await request('/api/projects', 'POST', { name: 'Android fixture', artifactPath: apk })
    assert.equal(android.status, 201)
    assert.equal(android.data.framework, 'android')
    const download = await fetch(`${base}/api/projects/${android.data.id}/download`)
    assert.equal(download.headers.get('content-type'), 'application/vnd.android.package-archive')
    assert.match(download.headers.get('content-disposition'), /^attachment;/)
    assert.equal(await download.text(), 'PK-test-application')
    assert.equal((await request(`/api/projects/${android.data.id}/start`, 'POST')).status, 400)
    assert.equal((await request('/api/projects', 'POST', { name: 'Not APK', artifactPath: path.join(projectDirectory, 'package.json') })).status, 400)
    await request(`/api/projects/${android.data.id}`, 'DELETE')
    let projects = (await request('/api/projects')).data
    assert.equal(projects.length, 1)
    const fixture = projects[0]
    const movedDirectory = projectDirectory + '-moved'
    await rename(projectDirectory, movedDirectory)
    try {
      const metadataOnly = await request(`/api/projects/${fixture.id}`, 'PUT', { ...fixture, pinned: true })
      assert.equal(metadataOnly.status, 200)
      assert.equal(metadataOnly.data.pinned, true)
    } finally { await rename(movedDirectory, projectDirectory) }
    assert.equal((await request('/api/projects', 'POST', fixture)).status, 400)
    assert.equal((await request('/api/scan', 'POST')).data.find(project => project.directory === projectDirectory).imported, true)
    assert.equal((await request('/api/media', 'POST', { data: Buffer.from('<svg onload="alert(1)"></svg>').toString('base64') })).status, 400)
    const image = await request('/api/media', 'POST', {
      data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ5kAAAAASUVORK5CYII=',
    })
    assert.equal(image.status, 201)
    const imageResponse = await fetch(base + image.data.url)
    assert.equal(imageResponse.headers.get('content-type'), 'image/png')
    assert.ok((await imageResponse.arrayBuffer()).byteLength > 0)
    const online = await request('/api/projects', 'POST', { name: 'Website', onlineUrl: 'https://example.com', tags: ['React'] })
    assert.equal(online.status, 201)
    const pinned = await request(`/api/projects/${online.data.id}`, 'PUT', { ...online.data, pinned: true })
    assert.equal(pinned.data.pinned, true)
    const thai = await request(`/api/projects/${online.data.id}`, 'PUT', { ...pinned.data, description: 'ภาษาไทยต้องไม่กลายเป็นเครื่องหมายคำถาม' })
    assert.equal(thai.data.description, 'ภาษาไทยต้องไม่กลายเป็นเครื่องหมายคำถาม')
    assert.equal((await request(`/api/projects/${online.data.id}`, 'PUT', { ...thai.data, description: '????????????' })).status, 400)
    assert.equal((await request(`/api/projects/${online.data.id}`, 'DELETE')).status, 200)
    appPort = await allocatePort()
    const updated = await request(`/api/projects/${fixture.id}`, 'PUT', { ...fixture, port: appPort })
    assert.equal(updated.status, 200)
    const occupied = net.createServer()
    await new Promise(resolve => occupied.listen(appPort, '127.0.0.1', resolve))
    assert.equal((await request(`/api/projects/${fixture.id}/start`, 'POST')).status, 400)
    await new Promise(resolve => occupied.close(resolve))
    const started = await request(`/api/projects/${fixture.id}/start`, 'POST')
    assert.equal(started.status, 200, JSON.stringify(started.data))
    const status = await eventually(async () => {
      const result = await request(`/api/projects/${fixture.id}/logs`)
      if (result.data.state === 'error') throw new Error(result.data.logs.join('\n'))
      return result.data.state === 'running' && result.data
    })
    assert.equal(await (await fetch(status.url)).text(), 'fixture healthy')
    assert.equal((await request(`/api/projects/${fixture.id}/start`, 'POST')).status, 400)
    assert.equal((await request(`/api/projects/${fixture.id}`, 'DELETE')).status, 400)
    assert.equal((await request(`/api/projects/${fixture.id}`, 'PUT', { ...updated.data, port: appPort + 1 })).status, 400)
    assert.equal((await request(`/api/projects/${fixture.id}/stop`, 'POST')).status, 200)
    assert.equal(await eventually(() => portFree(appPort)), true)
    assert.equal((await request(`/api/projects/${fixture.id}/logs`)).data.state, 'stopped')
    assert.equal((await request('/api/export')).data.projects.length, 1)
    const staticDirectory = path.join(workspace, 'static')
    await mkdir(staticDirectory)
    await writeFile(path.join(staticDirectory, 'index.html'), '<h1>Static preview works</h1>')
    await writeFile(path.join(staticDirectory, 'credentials.env'), 'private')
    const html = await request('/api/projects', 'POST', { name: 'HTML fixture', directory: staticDirectory })
    assert.equal(html.status, 201)
    assert.equal(html.data.framework, 'static')
    assert.equal((await request(`/api/projects/${html.data.id}/start`, 'POST')).status, 200)
    const htmlStatus = await eventually(async () => {
      const result = await request(`/api/projects/${html.data.id}/logs`)
      return result.data.state === 'running' && result.data
    })
    assert.match(await (await fetch(htmlStatus.url)).text(), /Static preview works/)
    assert.equal((await request(`/api/projects/${html.data.id}/preview?source=local`)).data.embeddable, true)
    assert.equal((await fetch(`${htmlStatus.url}/credentials.env`)).status, 404)
    assert.equal((await fetch(`${htmlStatus.url}/package.json`)).status, 404)
    await request(`/api/projects/${html.data.id}/stop`, 'POST')
    await request(`/api/projects/${html.data.id}`, 'DELETE')
    // Prove graceful shutdown also terminates the npm process tree.
    assert.equal((await request(`/api/projects/${fixture.id}/start`, 'POST')).status, 200)
    await eventually(async () => (await request(`/api/projects/${fixture.id}/logs`)).data.state === 'running')
  } finally {
    if (app.exitCode === null) {
      // Request the same graceful shutdown as Ctrl+C without Windows' force-kill semantics.
      const exited = once(app, 'exit')
      app.send('shutdown')
      await exited
    }
    if (appPort) assert.equal(await eventually(() => portFree(appPort)), true)
    await rm(temp, { recursive: true, force: true })
  }
})
