import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { inspectProject, safeDirectory, safeArtifact, scanProjects, validateProject } from '../server/projects.mjs'
import { createStore } from '../server/store.mjs'
import { onlineProjects } from '../server/online-projects.mjs'
import { isCorruptedText, repairProjectMetadata } from '../server/text-integrity.mjs'
import { embeddingAllowed } from '../server/preview-check.mjs'

test('project validation rejects unsafe URLs, script names, invalid ports and missing source', () => {
  const valid = { name: 'Example', onlineUrl: 'https://example.com' }
  assert.equal(validateProject(valid).script, 'dev')
  for (const onlineUrl of ['javascript:alert(1)', 'file:///D:/Web', 'https://user:password@example.com', 'not a url']) {
    assert.throws(() => validateProject({ ...valid, onlineUrl }))
  }
  for (const port of [4310, 4311, 1, 65536, 4420.5, 'wat']) assert.throws(() => validateProject({ ...valid, port }))
  assert.throws(() => validateProject({ ...valid, script: 'dev && calc' }))
  assert.throws(() => validateProject({ name: 'No source' }))
  assert.throws(() => validateProject({ onlineUrl: 'https://example.com' }))
  assert.deepEqual(validateProject({ ...valid, tags: ['React', 'React', ''] }).tags, ['React'])
  assert.equal(validateProject({ ...valid, coverUrl: '/project-covers/arcana.png', iconUrl: '/media/abc-123.png' }).coverUrl, '/project-covers/arcana.png')
  for (const coverUrl of ['//evil.example/cover.png', '/project-covers/../secret.png', '/media/%2e%2e/secret.png', 'file:///private.png']) {
    assert.throws(() => validateProject({ ...valid, coverUrl }))
  }
})

test('scanner finds nested projects but skips dependencies and self', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hub-scan-'))
  try {
    for (const item of ['app', 'nested/site', 'node_modules/hidden', 'hub']) {
      await mkdir(path.join(root, item), { recursive: true })
      await writeFile(path.join(root, item, 'package.json'), JSON.stringify({ name: item, scripts: { dev: 'vite' }, devDependencies: { vite: '*' } }))
    }
    const found = await scanProjects(root, path.join(root, 'hub'))
    assert.deepEqual(found.map(project => project.name), ['app', 'site'])
    const info = await inspectProject(root, 'app')
    assert.equal(info.framework, 'vite')
    assert.deepEqual(info.scripts, ['dev'])
    await assert.rejects(() => safeDirectory(root, '..'))
    await assert.rejects(() => safeDirectory(root, root))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('SQLite retains edits and deletions after restart', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'hub-store-'))
  let store = createStore(directory)
  try {
    const project = store.save(validateProject({ name: 'Example', onlineUrl: 'https://example.com' }))
    assert.equal(store.list().length, 1)
    store.save({ ...project, pinned: true })
    store.markInitialized()
    store.close()
    store = createStore(directory)
    assert.equal(store.initialized(), true)
    assert.equal(store.get(project.id).pinned, true)
    store.remove(project.id)
    assert.equal(store.list().length, 0)
    assert.equal(store.initialized(), true)
  } finally { store.close(); await rm(directory, { recursive: true, force: true }) }
})

test('junctions and symlinks cannot escape the workspace', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hub-junction-'))
  const outside = await mkdtemp(path.join(os.tmpdir(), 'hub-outside-'))
  try {
    await symlink(outside, path.join(root, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')
    await assert.rejects(() => safeDirectory(root, 'escape'), /workspace/)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('production links are explicit verified HTTPS URLs, not guessed for every project', () => {
  assert.equal(onlineProjects.arcana, 'https://arcana-eight-henna.vercel.app')
  assert.equal(onlineProjects.balanz, 'https://balanz-phi.vercel.app')
  assert.equal(onlineProjects.portfolio, 'https://portfolio-chi-jade-72.vercel.app')
  assert.equal(onlineProjects['smart-expense'], 'https://smart-expense-taupe.vercel.app')
  assert.equal(onlineProjects['loot-craft'], undefined)
  assert.equal(onlineProjects.syncspace, undefined)
  for (const url of Object.values(onlineProjects)) assert.equal(new URL(url).protocol, 'https:')
})

test('scanner supports Flutter, single-page dashboards and merges an APK into its project', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hub-native-'))
  try {
    await mkdir(path.join(root, 'study/build/web'), { recursive: true })
    await writeFile(path.join(root, 'study/pubspec.yaml'), 'name: study_app\n')
    await writeFile(path.join(root, 'study/build/web/index.html'), '<h1>Flutter build</h1>')
    await mkdir(path.join(root, 'MobileApp'))
    await writeFile(path.join(root, 'MobileApp/index.html'), '<title>BedScale</title>')
    await mkdir(path.join(root, 'APK'))
    await writeFile(path.join(root, 'APK/Bedscale.apk'), Buffer.from('PK-test-apk'))
    const found = await scanProjects(root, path.join(root, 'hub'))
    assert.equal(found.length, 2)
    const bedscale = found.find(project => project.packageName === 'bedscale')
    assert.equal(bedscale.projectType, 'mobile')
    assert.equal(bedscale.artifactName, 'Bedscale.apk')
    assert.equal(bedscale.launchable, true)
    const flutter = found.find(project => project.framework === 'flutter')
    assert.equal(flutter.launchable, true)
    assert.deepEqual(flutter.scripts, ['preview'])
    await assert.rejects(() => safeArtifact(root, path.join(root, 'MobileApp/index.html')))
    const input = validateProject({ name: 'App', artifactPath: bedscale.artifactPath })
    assert.equal(input.artifactPath, bedscale.artifactPath)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('Thai metadata is repaired only when corrupted, and corrupt writes are rejected', () => {
  const hydro = repairProjectMetadata({ name: 'Hydro Vision Plus', framework: 'vite', description: '?????????????? ??????????? ?????????????????????????' })
  assert.match(hydro.description, /เว็บแอปเฝ้าระวังน้ำท่วม/)
  assert.equal(hydro.projectType, 'web')
  assert.equal(isCorruptedText(hydro.description), false)
  const custom = repairProjectMetadata({ name: 'Hydro Vision Plus', framework: 'vite', description: 'รายละเอียดที่เจ้าของแก้เอง' })
  assert.equal(custom.description, 'รายละเอียดที่เจ้าของแก้เอง')
  assert.equal(isCorruptedText('ทำไมใช้งานไม่ได้???'), false)
  assert.throws(() => validateProject({ name: 'Thai test', description: '??????????', onlineUrl: 'https://example.com' }), /ข้อความเสีย/)
  const valid = validateProject({ name: 'ทดสอบภาษาไทย', description: 'ระดับน้ำและการแจ้งเตือน', onlineUrl: 'https://example.com' })
  assert.equal(JSON.parse(JSON.stringify(valid)).description, 'ระดับน้ำและการแจ้งเตือน')
})

test('preview respects X-Frame-Options and CSP instead of rendering blocked frames', () => {
  const parent = 'http://127.0.0.1:4310'
  const target = 'https://example.com'
  assert.equal(embeddingAllowed(new Headers(), target, parent), true)
  assert.equal(embeddingAllowed(new Headers({ 'X-Frame-Options': 'DENY' }), target, parent), false)
  assert.equal(embeddingAllowed(new Headers({ 'X-Frame-Options': 'SAMEORIGIN' }), target, parent), false)
  assert.equal(embeddingAllowed(new Headers({ 'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'" }), target, parent), false)
  assert.equal(embeddingAllowed(new Headers({ 'Content-Security-Policy': "frame-ancestors 'self'" }), target, parent), false)
  assert.equal(embeddingAllowed(new Headers({ 'Content-Security-Policy': `frame-ancestors ${parent}` }), target, parent), true)
  assert.equal(embeddingAllowed(new Headers({ 'Content-Security-Policy': "frame-ancestors *" }), target, parent), true)
})
