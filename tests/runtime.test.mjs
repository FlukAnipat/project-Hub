import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { createRuntime, portFree } from '../server/runtime.mjs'

test('a listening port is not marked running until HTTP is healthy; cancellation does not spawn', { timeout: 20000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hub-health-'))
  const directory = path.join(root, 'web')
  await mkdir(path.join(directory, 'node_modules'), { recursive: true })
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: 'health-fixture', scripts: { dev: 'node web.mjs' } }))
  await writeFile(path.join(directory, 'web.mjs'), `
    import http from 'node:http'; import {existsSync} from 'node:fs';
    http.createServer((req,res)=>{res.statusCode=existsSync('ready.flag')?200:503;res.end('health fixture')}).listen(Number(process.env.PORT),'127.0.0.1');
  `)
  const socket = net.createServer()
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  const runtime = createRuntime(root)
  const project = { id: 'fixture', name: 'Health fixture', directory, script: 'dev', port }
  const waitFor = async check => {
    for (let index = 0; index < 60; index++) {
      if (await check()) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error('Fixture was not ready')
  }
  try {
    const cancelled = runtime.start(project)
    await runtime.stop(project.id)
    await assert.rejects(cancelled, /ยกเลิก/)
    assert.equal(await portFree(port), true)
    await runtime.start(project)
    await waitFor(async () => !(await portFree(port)))
    const starting = await runtime.status(project.id)
    assert.equal(starting.state, 'starting')
    assert.equal(starting.url, null)
    assert.equal(starting.canStop, true)
    await writeFile(path.join(directory, 'ready.flag'), 'ready')
    await waitFor(async () => (await runtime.status(project.id)).state === 'running')
    await runtime.stop(project.id)
    await waitFor(() => portFree(port))
  } finally { await runtime.close(); await rm(root, { recursive: true, force: true }) }
})
