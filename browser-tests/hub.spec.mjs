import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'

let app, temp, base, directory, localPort
async function freePort() {
  const server = net.createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}

test.beforeAll(async () => {
  temp = await mkdtemp(path.join(os.tmpdir(), 'hub-browser-'))
  const workspace = path.join(temp, 'workspace')
  directory = path.join(workspace, 'Browser Fixture')
  await mkdir(path.join(directory, 'node_modules'), { recursive: true })
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: 'browser-fixture', scripts: { dev: 'node web.mjs' } }))
  await writeFile(path.join(directory, 'web.mjs'), `
    import http from 'node:http';
    http.createServer((req,res) => {res.setHeader('Content-Type','text/html');res.end('<h1>Local preview works</h1>')}).listen(Number(process.env.PORT),'127.0.0.1');
  `)
  const port = await freePort()
  localPort = await freePort()
  base = `http://127.0.0.1:${port}`
  app = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, HUB_WORKSPACE: workspace, HUB_DATA_DIR: path.join(temp, 'data'), HUB_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  let output = ''
  app.stdout.on('data', data => { output += data })
  app.stderr.on('data', data => { output += data })
  await expect.poll(async () => {
    if (app.exitCode !== null) throw new Error(output)
    try { return (await fetch(`${base}/api/session`)).status } catch { return 0 }
  }).toBe(200)
  const session = await (await fetch(`${base}/api/session`)).json()
  const projects = await (await fetch(`${base}/api/projects`)).json()
  const project = projects[0]
  await fetch(`${base}/api/projects/${project.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Hub-Token': session.token },
    body: JSON.stringify({ ...project, port: localPort, tags: ['Node.js', 'Test'] }),
  })
})

test.afterAll(async () => {
  if (app && app.exitCode === null) {
    const exited = once(app, 'exit')
    app.send('shutdown')
    await exited
  }
  if (temp) await rm(temp, { recursive: true, force: true })
})

test('add, search, pin, edit and remove an online project persistently', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(base)
  await expect(page.getByRole('button', { name: 'Browser Fixture', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'เพิ่มโปรเจกต์', exact: true }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('ชื่อโปรเจกต์').fill('Online Test')
  await dialog.getByLabel('ลิงก์เว็บไซต์').fill('https://example.com')
  await dialog.getByLabel('รายละเอียด', { exact: true }).fill('A browser-tested project')
  await dialog.getByLabel('แท็ก').fill('React, BrowserTest')
  await dialog.getByRole('button', { name: 'เพิ่มโปรเจกต์', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await page.getByRole('textbox', { name: 'ค้นหาโปรเจกต์' }).fill('BrowserTest')
  await expect(page.locator('.project-card')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'เปิดเว็บไซต์' })).toHaveAttribute('href', 'https://example.com')
  const newTabLink = page.getByRole('link', { name: 'เปิด Online Test ในแท็บใหม่', exact: true })
  await expect(newTabLink).toHaveAttribute('target', '_blank')
  await page.context().route('https://example.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Online preview works</h1>' }))
  const openedOnline = page.waitForEvent('popup')
  await newTabLink.click()
  const onlineTab = await openedOnline
  await expect(onlineTab.getByRole('heading', { name: 'Online preview works' })).toBeVisible()
  expect(await onlineTab.evaluate(() => window.opener === null)).toBe(true)
  await onlineTab.close()
  await page.getByRole('button', { name: 'ปักหมุด Online Test', exact: true }).click()
  await expect(page.getByRole('button', { name: 'เลิกปักหมุด Online Test' })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await page.getByRole('button', { name: 'Online Test', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'แก้ไข', exact: true }).click()
  await page.getByLabel('ชื่อโปรเจกต์').fill('Online Test Updated')
  await page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }).click()
  await expect(page.getByRole('dialog')).toHaveAttribute('aria-label', 'Online Test Updated')
  await page.getByRole('button', { name: 'นำโปรเจกต์ออกจากรายการ', exact: true }).click()
  await page.getByRole('button', { name: 'นำออกจากรายการ', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Online Test Updated', exact: true })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('start local npm script, render iframe, switch device and stop process', async ({ page }) => {
  await page.goto(base)
  await page.getByRole('button', { name: 'เปิดในเครื่อง', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('กำลังทำงาน', { exact: true })).toBeVisible({ timeout: 15000 })
  await dialog.getByRole('button', { name: 'ดูตัวอย่าง', exact: true }).click()
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Local preview works' })).toBeVisible()
  await dialog.getByRole('button', { name: 'พรีวิว Mobile' }).click()
  expect(await dialog.locator('iframe').evaluate(element => element.getBoundingClientRect().width)).toBeLessThanOrEqual(390)
  await dialog.getByRole('button', { name: 'ดู log', exact: true }).click()
  await expect(dialog.getByRole('log')).toContainText('npm run dev')
  await dialog.getByRole('button', { name: 'หยุด', exact: true }).click()
  await expect(dialog.getByText('ยังไม่เปิด', { exact: true })).toBeVisible()
})

test('scan avoids duplicates; keyboard closes dialog and restores focus', async ({ page }) => {
  await page.goto(base)
  const scanButton = page.getByRole('button', { name: 'ค้นหาโปรเจกต์', exact: true })
  await scanButton.click()
  await expect(page.getByRole('dialog')).toContainText('Browser Fixture')
  await expect(page.getByRole('dialog')).toContainText('เพิ่มแล้ว')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(scanButton).toBeFocused()
  await page.getByRole('textbox', { name: 'ค้นหาโปรเจกต์' }).fill('no-project-has-this-name')
  await expect(page.getByText('ยังไม่พบโปรเจกต์ที่ตรงกัน')).toBeVisible()
  await page.getByRole('button', { name: 'ล้างตัวกรอง' }).click()
  await expect(page.locator('.project-card')).toHaveCount(1)
})

test('new-tab button starts a stopped local project and opens it when ready', async ({ page }) => {
  await page.goto(base)
  const opened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'เปิด Browser Fixture ในแท็บใหม่', exact: true }).click()
  const tab = await opened
  await expect(tab.getByRole('heading', { name: 'Local preview works' })).toBeVisible({ timeout: 15000 })
  expect(await tab.evaluate(() => window.opener === null)).toBe(true)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'เปิด Browser Fixture ในแท็บใหม่', exact: true })).toHaveAttribute('href', `http://127.0.0.1:${localPort}`)
  await tab.close()
  await page.getByRole('button', { name: 'หยุด Browser Fixture', exact: true }).click()
  await expect(page.getByRole('button', { name: 'เปิด Browser Fixture ในแท็บใหม่', exact: true })).toBeVisible()
})

test('mobile layout, navigation, list view and editor have no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base)
  await expect(page.getByRole('button', { name: 'Browser Fixture', exact: true })).toBeVisible()
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(await overflow()).toBe(false)
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'โปรเจกต์ในเครื่อง', exact: false }).click()
  await expect(page.getByRole('navigation', { name: 'เมนูหลัก' })).toBeVisible()
  await page.getByRole('button', { name: 'มุมมองรายการ' }).click()
  expect(await overflow()).toBe(false)
  await page.getByRole('button', { name: 'เพิ่มโปรเจกต์', exact: true }).click()
  expect(await overflow()).toBe(false)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.screenshot({ path: 'test-results/mobile-editor.png', fullPage: true })
  await page.keyboard.press('Escape')
  await page.screenshot({ path: 'test-results/mobile-home.png', fullPage: true })
})

test('Launchpad branding has working vector, browser and Apple icons', async ({ page }) => {
  await page.goto(base)
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/favicon.svg?v=launchpad')
  for (const [file, size] of [['icon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
    const response = await page.request.get(`${base}/${file}`)
    expect(response.ok()).toBe(true)
    const png = await response.body()
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(size)
    expect(png.readUInt32BE(20)).toBe(size)
  }
  const ico = await page.request.get(`${base}/favicon.ico`)
  expect(ico.ok()).toBe(true)
  expect((await ico.body()).readUInt16LE(2)).toBe(1)
  await expect(page.locator('.launch-mark img')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  const mobileLogo = page.locator('.launch-mobile-brand')
  await expect(mobileLogo).toBeVisible()
  expect(await mobileLogo.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
})

test('themes follow the system, persist explicit choices and update browser colors', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(base)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'ตามระบบ', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Light mode', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => localStorage.getItem('project-hub-theme'))).toBe('light')
  await page.getByRole('button', { name: 'Dark mode', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0d101b')
  await page.getByRole('button', { name: 'เพิ่มโปรเจกต์', exact: true }).click()
  expect(await page.getByRole('dialog').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(23, 28, 45)')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'ตามระบบ', exact: true }).click()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('launchpad concept and both themes fit small and large viewports with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(base)
  await expect(page.locator('.project-card')).toHaveCount(1)
  for (const mode of ['Light mode', 'Dark mode']) {
    await page.getByRole('button', { name: mode, exact: true }).click()
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `${mode} at ${width}`).toBe(false)
    }
    await expect(page.locator('.main-shell')).toHaveCSS('margin-left', '88px')
    await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) })
    await page.screenshot({ path: `test-results/workspace-${mode.split(' ')[0].toLowerCase()}.png`, fullPage: true })
  }
  await expect(page.locator('.workspace-sculpture')).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('ทุกไอเดีย พร้อมเปิดไปต่อ.')
})

test('3D artwork follows a mouse but keeps buttons still and resets for keyboard, menus and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(base)
  const card = page.locator('.project-card')
  await expect(card).toHaveCount(1)
  const target = card.locator('.project-title')
  const before = await target.boundingBox()
  const move = () => card.dispatchEvent('pointermove', { pointerType: 'mouse', clientX: 300, clientY: 500 })
  await move()
  await expect(card).toHaveAttribute('data-depth-active', 'true')
  await expect.poll(() => card.locator('.launch-app-emblem').evaluate(element => getComputedStyle(element).transform)).not.toBe('none')
  const after = await target.boundingBox()
  expect(Math.abs(before.x - after.x)).toBeLessThan(1)
  expect(Math.abs(before.y - after.y)).toBeLessThan(1)
  await card.dispatchEvent('pointerleave')
  await expect(card).not.toHaveAttribute('data-depth-active')
  await move()
  await expect(card).toHaveAttribute('data-depth-active', 'true')
  await target.focus()
  await expect(card).not.toHaveAttribute('data-depth-active')
  await card.getByRole('button', { name: 'ตัวเลือก Browser Fixture' }).click()
  await move()
  await expect(card).not.toHaveAttribute('data-depth-active')
  await expect(card.getByRole('button', { name: 'แก้ไขโปรเจกต์', exact: true })).toBeVisible()
  await page.getByRole('heading', { level: 1 }).click()
  await move()
  await expect(card).toHaveAttribute('data-depth-active', 'true')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(card).not.toHaveAttribute('data-depth-active')
  await move()
  await expect(card).not.toHaveAttribute('data-depth-active')
})

test('touch devices keep 3D interaction off and the main launch action has a large target', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  try {
    const page = await context.newPage()
    await page.goto(base)
    const card = page.locator('.project-card')
    await expect(card).toHaveCount(1)
    await card.dispatchEvent('pointermove', { pointerType: 'touch', clientX: 180, clientY: 500 })
    await expect(card).not.toHaveAttribute('data-depth-active')
    const action = card.getByRole('button', { name: 'เปิด Browser Fixture ในแท็บใหม่', exact: true })
    const bounds = await action.boundingBox()
    expect(bounds.height).toBeGreaterThanOrEqual(44)
    await card.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  } finally { await context.close() }
})

test('upload real image files and offer online and local actions on the same card', async ({ page }) => {
  await page.goto(base)
  await page.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
  await page.getByRole('button', { name: 'แก้ไข', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('ลิงก์เว็บไซต์').fill('https://example.com')
  await dialog.locator('summary').filter({ hasText: 'เปลี่ยนภาพ' }).click()
  const image = { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ5kAAAAASUVORK5CYII=', 'base64') }
  await dialog.getByLabel('อัปโหลดรูปปก', { exact: true }).setInputFiles(image)
  await expect(dialog.getByRole('img', { name: 'ภาพปกที่เลือก' })).toHaveAttribute('src', /\/media\/.+\.png/)
  await dialog.getByLabel('อัปโหลดโลโก้', { exact: true }).setInputFiles(image)
  await expect(dialog.getByRole('img', { name: 'โลโก้ที่เลือก' })).toHaveAttribute('src', /\/media\/.+\.png/)
  await dialog.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }).click()
  await page.keyboard.press('Escape')
  await page.reload()
  const card = page.locator('.project-card')
  await expect(card.getByRole('link', { name: 'ออนไลน์' })).toHaveAttribute('href', 'https://example.com')
  await expect(card.getByRole('button', { name: 'ในเครื่อง', exact: true })).toBeVisible()
  await expect(card.locator('.project-app-icon')).toBeVisible()
  expect(await card.locator('.cover > img').evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true)
})

test('project pages do not display local paths or storage details', async ({ page }) => {
  const expectNoPrivateDetails = async () => {
    const text = await page.locator('body').innerText()
    expect(text).not.toContain(directory)
    expect(text).not.toContain('hub.sqlite')
    expect(text).not.toContain('ข้อมูลเก็บในเครื่อง')
    expect(text).not.toMatch(/[A-Za-z]:\\/)
  }
  await page.goto(base)
  await expect(page.locator('.project-card')).toHaveCount(1)
  await expectNoPrivateDetails()
  await page.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
  await expectNoPrivateDetails()
  await page.getByRole('button', { name: 'แก้ไข', exact: true }).click()
  await expectNoPrivateDetails()
  await expect(page.getByLabel('npm script')).not.toBeVisible()
  await expect(page.getByLabel('อัปโหลดรูปปก')).not.toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'ค้นหาโปรเจกต์', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Browser Fixture')
  await expectNoPrivateDetails()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'เกี่ยวกับ Project Hub', exact: true }).click()
  await expectNoPrivateDetails()
})

test('curated project photos appear even when an older API has no saved artwork', async ({ page }) => {
  await page.route('**/api/projects', async route => {
    const response = await route.fetch()
    const projects = await response.json()
    await route.fulfill({ response, json: projects.map(project => ({ ...project, name: 'Arcana', coverUrl: '', iconUrl: '' })) })
  })
  await page.goto(base)
  await expect(page.getByRole('button', { name: 'Arcana', exact: true })).toBeVisible()
  await expect(page.locator('.project-card .cover > img')).toHaveAttribute('src', '/project-covers/arcana.png')
  await expect(page.locator('.project-app-icon')).toHaveAttribute('src', '/project-covers/arcana-icon.png')
  await expect.poll(() => page.locator('.project-card .cover > img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
})

test('Android packages appear as apps and download without trying to execute them', async ({ page }) => {
  const artifactPath = path.join(temp, 'workspace', 'my-app.apk')
  await writeFile(artifactPath, Buffer.from('PK-fixture-apk'))
  const session = await (await fetch(`${base}/api/session`)).json()
  const headers = { 'Content-Type': 'application/json', 'X-Hub-Token': session.token }
  const response = await fetch(`${base}/api/projects`, {
    method: 'POST', headers, body: JSON.stringify({ name: 'Android app', artifactPath, tags: ['Android', 'APK'] }),
  })
  expect(response.status).toBe(201)
  const project = await response.json()
  try {
    await page.goto(base)
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'แอปพลิเคชัน', exact: false }).click()
    await expect(page.locator('.project-card')).toHaveCount(1)
    await page.getByRole('button', { name: 'รายละเอียดแอป Android app', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('แอป Android')
    await expect(dialog.getByRole('button', { name: 'เริ่มโปรเจกต์' })).toHaveCount(0)
    const downloaded = page.waitForEvent('download')
    await dialog.getByRole('link', { name: 'ดาวน์โหลด APK', exact: true }).click()
    const file = await downloaded
    expect(file.suggestedFilename()).toBe('my-app.apk')
    expect(await readFile(await file.path(), 'utf8')).toBe('PK-fixture-apk')
    expect(await page.locator('body').innerText()).not.toContain(artifactPath)
  } finally {
    await fetch(`${base}/api/projects/${project.id}`, { method: 'DELETE', headers, body: '{}' })
  }
})

test('website, Flutter app and APK labels are explicit; Hydro explanation is valid Thai', async ({ page }) => {
  await page.route('**/api/projects', async route => {
    const response = await route.fetch()
    const [baseProject] = await response.json()
    const projects = [
      { ...baseProject, id: 'hydro-case', name: 'Hydro Vision Plus', framework: 'vite', projectType: 'web', onlineUrl: 'https://crru-flood-warning.com/', description: '?????????????? ??????????? ?????????????????????????', artifactPath: '' },
      { ...baseProject, id: 'flutter-case', name: 'Flutter app case', framework: 'flutter', projectType: 'mobile', launchable: true, onlineUrl: '', artifactPath: '' },
      { ...baseProject, id: 'android-case', name: 'Android case', framework: 'android', projectType: 'mobile', directory: '', launchable: false, onlineUrl: '', artifactPath: 'registered.apk' },
    ]
    await route.fulfill({ response, json: projects })
  })
  await page.goto(base)
  const cards = page.locator('.project-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.filter({ has: page.getByRole('button', { name: 'Hydro Vision Plus', exact: true }) }).locator('.project-kind')).toHaveText('เว็บไซต์')
  await expect(cards.filter({ has: page.getByRole('button', { name: 'Flutter app case', exact: true }) }).locator('.project-kind')).toHaveText('แอป Flutter')
  await expect(cards.filter({ has: page.getByRole('button', { name: 'Android case', exact: true }) }).locator('.project-kind')).toHaveText('แอป Android')
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'เว็บไซต์ทั้งหมด', exact: false }).click()
  await expect(cards).toHaveCount(1)
  await page.getByRole('button', { name: 'Hydro Vision Plus', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('เว็บแอปเฝ้าระวังน้ำท่วม')
  await expect(dialog).toContainText('CCTV')
  await expect(dialog).toContainText('ข้อมูลย้อนหลัง')
  await expect(dialog).toContainText('ไม่ใช่ APK')
  expect(await dialog.innerText()).not.toMatch(/\?{3,}|\uFFFD/)
})

test('blocked embedding never creates a broken iframe and keeps the new-tab link', async ({ page }) => {
  await page.route('**/api/projects/*/preview?source=online', route => route.fulfill({
    json: { available: true, embeddable: false, status: 200, reason: 'เว็บไซต์นี้ป้องกันการฝังหน้าเพื่อความปลอดภัย กรุณาเปิดในแท็บใหม่' },
  }))
  await page.goto(base)
  await page.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'ดูตัวอย่าง', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('ป้องกันการฝังหน้า')
  await expect(dialog.locator('iframe')).toHaveCount(0)
  await expect(dialog.getByRole('link', { name: 'เปิดเว็บไซต์ในแท็บใหม่', exact: true })).toHaveAttribute('href', 'https://example.com')
})

test('switching preview source cancels a stale availability check', async ({ page }) => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route('**/api/projects/*/preview?source=online', async route => {
    await gate
    await route.fulfill({ json: { available: true, embeddable: true, reason: '' } })
  })
  await page.goto(base)
  await page.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'ดูตัวอย่าง', exact: true }).click()
  await dialog.getByRole('button', { name: 'ในเครื่อง', exact: true }).click()
  release()
  await expect(dialog.getByRole('button', { name: 'เริ่มโปรเจกต์', exact: true })).toBeVisible()
  await expect(dialog.locator('iframe')).toHaveCount(0)
})

test('legacy backend disables unsupported app operations instead of producing errors', async ({ page }) => {
  await page.route('**/api/session', async route => {
    const response = await route.fetch()
    const session = await response.json()
    delete session.apiVersion; delete session.capabilities
    await route.fulfill({ response, json: session })
  })
  await page.route('**/api/projects', async route => {
    const response = await route.fetch()
    const projects = await response.json()
    await route.fulfill({ response, json: projects.map(project => ({ ...project, framework: 'flutter', projectType: 'mobile', launchable: true, onlineUrl: '' })) })
  })
  await page.goto(base)
  await expect(page.locator('.server-upgrade-banner')).toContainText('เซิร์ฟเวอร์ยังเป็นรุ่นเก่า')
  await expect(page.getByRole('button', { name: 'เปิด Browser Fixture ในแท็บใหม่', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
  await expect(page.getByRole('button', { name: 'ต้องรีสตาร์ต Hub', exact: true })).toBeDisabled()
})

test('session renewal retries a rejected mutation once without duplicate writes', async ({ page }) => {
  await page.goto(base)
  const button = page.locator('.project-card .pin-button').first()
  await expect(button).toBeVisible()
  const before = await button.getAttribute('aria-pressed')
  let puts = 0
  await page.route('**/api/projects/*', async route => {
    if (route.request().method() !== 'PUT') return route.continue()
    puts++
    if (puts === 1) return route.fulfill({ status: 403, json: { code: 'SESSION_EXPIRED', error: 'Expired' } })
    return route.continue()
  })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true')
  expect(puts).toBe(2)
})

test('rapid new-tab clicks start once and stopping cancels the waiting tab', async ({ page }) => {
  let projectId
  await page.route('**/api/projects', async route => {
    const response = await route.fetch()
    const projects = await response.json()
    projectId = projects[0].id
    await route.fulfill({ response, json: projects.map(project => ({ ...project, onlineUrl: '' })) })
  })
  let starts = 0
  await page.route('**/api/projects/*/start', route => { starts++; return route.fulfill({ json: { state: 'starting', logs: [], url: null, canStop: true } }) })
  await page.route('**/api/status', route => route.fulfill({ json: projectId ? { [projectId]: { state: 'starting', logs: [], url: null, canStop: true } } : {} }))
  await page.route('**/api/projects/*/stop', route => route.fulfill({ json: { state: 'stopped', logs: [], url: null, canStop: false } }))
  await page.goto(base)
  const opened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'เปิด Browser Fixture ในแท็บใหม่', exact: true }).dblclick()
  const tab = await opened
  await expect.poll(() => starts).toBe(1)
  await page.getByRole('button', { name: 'หยุด Browser Fixture', exact: true }).click()
  await expect.poll(() => tab.isClosed()).toBe(true)
})

test('invalid server output produces a readable error rather than a page crash', async ({ page }) => {
  await page.route('**/api/projects', route => route.fulfill({ contentType: 'text/html', status: 502, body: '<h1>Bad gateway</h1>' }))
  await page.goto(base)
  await expect(page.getByRole('alert')).toContainText('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง')
  expect(await page.locator('body').innerText()).not.toContain('Unexpected token')
})

test('keyboard focus skips inputs inside collapsed optional sections', async ({ page }) => {
  await page.goto(base)
  await page.getByRole('button', { name: 'Browser Fixture', exact: true }).click()
  await page.getByRole('button', { name: 'แก้ไข', exact: true }).click()
  await page.getByRole('dialog').focus()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'ปิดหน้าต่าง', exact: true })).toBeFocused()
})

test('invalid status data does not crash the workspace', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/status', route => route.fulfill({ json: null }))
  await page.goto(base)
  await expect(page.getByRole('alert')).toContainText('ข้อมูลสถานะโปรเจกต์ไม่ถูกต้อง')
  expect(errors).toEqual([])
})

test('missing APK shows an error without downloading an error page as an app', async ({ page }) => {
  const artifactPath = path.join(temp, 'workspace', 'missing-check.apk')
  await writeFile(artifactPath, Buffer.from('PK-test'))
  const session = await (await fetch(`${base}/api/session`)).json()
  const headers = { 'Content-Type': 'application/json', 'X-Hub-Token': session.token }
  const response = await fetch(`${base}/api/projects`, { method: 'POST', headers, body: JSON.stringify({ name: 'Missing APK example', artifactPath }) })
  const project = await response.json()
  let downloads = 0
  try {
    await page.route(`**/api/projects/${project.id}/download`, route => {
      if (route.request().method() === 'HEAD') return route.fulfill({ status: 404, body: '' })
      downloads++
      return route.continue()
    })
    await page.goto(base)
    await page.getByRole('link', { name: 'ดาวน์โหลด Missing APK example APK', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('ไม่พบไฟล์ APK')
    expect(downloads).toBe(0)
  } finally { await fetch(`${base}/api/projects/${project.id}`, { method: 'DELETE', headers, body: '{}' }) }
})

test('missing cover images fall back to artwork without leaving a broken preview frame', async ({ page }) => {
  await page.route('**/api/projects', async route => {
    const response = await route.fetch()
    const projects = await response.json()
    await route.fulfill({ response, json: projects.map(project => ({ ...project, coverUrl: 'https://example.com/missing-cover.png' })) })
  })
  await page.route('**/missing-cover.png', route => route.fulfill({ status: 404, body: '' }))
  await page.goto(base)
  const card = page.locator('.project-card')
  await expect(card).toHaveCount(1)
  await expect(card.locator('.cover > img')).toHaveCount(0)
  await expect(card.locator('.cover-browser-bar')).toHaveCount(0)
  await expect(card.locator('.cover-object')).toBeVisible()
})
