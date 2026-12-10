import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'

// A disposable copy of the project index; never touches the user's Hub database.
const socket = net.createServer()
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
const port = socket.address().port
await new Promise(resolve => socket.close(resolve))
const data = await mkdtemp(path.join(os.tmpdir(), 'hub-visual-'))
const app = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, HUB_DATA_DIR: data, HUB_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
})
const ready = new Promise((resolve, reject) => {
  app.stdout.on('data', chunk => { if (String(chunk).includes('http://127.0.0.1:')) resolve() })
  app.on('error', reject)
  app.on('exit', code => reject(new Error(`Review server exited ${code}`)))
})
let browser
try {
  await ready
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  await page.goto(`http://127.0.0.1:${port}`)
  await page.getByRole('button', { name: 'Arcana', exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  console.log('Cards:', await page.locator('.project-card').count(), 'Covers:', await page.locator('.project-card .cover > img').count(), 'Logos:', await page.locator('.project-app-icon').count())
  if (process.argv.includes('--preview-audit')) {
    const projects = await (await fetch(`http://127.0.0.1:${port}/api/projects`)).json()
    const checks = await Promise.all(projects.filter(project => project.onlineUrl).map(async project => {
      const result = await (await fetch(`http://127.0.0.1:${port}/api/projects/${project.id}/preview?source=online`)).json()
      return { name: project.name, ...result }
    }))
    console.log('Production preview checks:', JSON.stringify(checks, null, 2))
  }
  await mkdir('visual-review', { recursive: true })
  for (const mode of ['light', 'dark']) {
    await page.getByRole('button', { name: mode === 'light' ? 'Light mode' : 'Dark mode', exact: true }).click()
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.evaluate(async () => {
        window.scrollTo(0, 0)
        await document.fonts.ready
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await Promise.all([...document.querySelectorAll('.project-card img')].map(image => image.decode().catch(() => {})))
      })
      await page.waitForFunction(() => {
        const main = document.querySelector('.main-shell')
        const expected = innerWidth <= 600 ? 0 : innerWidth <= 850 ? 74 : 88
        return Math.abs(main.getBoundingClientRect().x - expected) < 1
      }, undefined, { timeout: 5000 })
      const metrics = await page.evaluate(() => ({
        width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth,
        mainX: document.querySelector('.main-shell').getBoundingClientRect().x,
      }))
      console.log(mode, metrics)
      if (metrics.overflow) throw new Error('Horizontal overflow')
      await page.screenshot({ path: `visual-review/${mode}-${width}.png`, fullPage: true, animations: 'disabled' })
    }
  }
  const failed = await page.locator('.project-card img').evaluateAll(images => images.filter(image => !image.complete || !image.naturalWidth).map(image => image.src))
  console.log('Failed images:', failed)
  if (failed.length) throw new Error('Broken project images')
} finally {
  await browser?.close()
  if (app.exitCode === null) {
    const exited = once(app, 'exit')
    app.send('shutdown')
    await exited
  }
  await rm(data, { recursive: true, force: true })
}
