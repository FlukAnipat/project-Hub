import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, copyFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createRuntime } from '../server/runtime.mjs'
import { inspectProject } from '../server/projects.mjs'
import { onlineProjects } from '../server/online-projects.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const workspace = path.resolve(process.env.HUB_WORKSPACE || path.join(root, '..'))
const output = path.join(root, 'public/project-covers')
await mkdir(output, { recursive: true })
const entries = [
  { slug: 'hydro', directory: 'Hydro vision plus/flood_warning_651463053_web', online: 'https://crru-flood-warning.com/', icon: 'public/img/logo.png' },
  { slug: 'portfolio', directory: 'portfolio', online: onlineProjects.portfolio, iconClip: { x: 38, y: 22, width: 70, height: 35 } },
  { slug: 'balanz', directory: 'Balanz', online: onlineProjects.balanz, icon: 'public/icon-192.png' },
  { slug: 'smart-expense', directory: 'Smart Expense', online: onlineProjects['smart-expense'], icon: 'public/pwa-192.png' },
  { slug: 'syncspace', directory: 'syncspace', route: '/login', iconClip: { x: 571, y: 80, width: 34, height: 34 } },
  { slug: 'arcana', directory: 'Arcana/arcana', online: onlineProjects.arcana, iconClip: { x: 74, y: 22, width: 35, height: 35 } },
  { slug: 'loot-craft', directory: 'Loot & Craft RPG', icon: 'public/favicon.svg' },
  { slug: 'shwe-flash', directory: 'shwe_flash', mobile: true, iconClip: { x: 20, y: 21, width: 52, height: 52 } },
  { slug: 'bedscale', directory: 'MobileApp', mobile: true },
  { slug: 'fall-detection', directory: 'Fall-detection/dashboard', blockDevices: true, iconClip: { x: 148, y: 237, width: 74, height: 74 } },
]
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7)
const onlineOnly = process.argv.includes('--online-only')
const newOnly = process.argv.includes('--new-only')
const runtime = createRuntime(workspace)
const browser = await chromium.launch()
const report = []
let stopping = false
async function close() {
  if (stopping) return
  stopping = true
  await runtime.close()
  await browser.close()
}
process.on('SIGINT', close)
process.on('SIGTERM', close)

try {
  for (const entry of entries.filter(entry => (!only || entry.slug === only) && (!onlineOnly || entry.online) && (!newOnly || ['shwe-flash', 'bedscale', 'fall-detection'].includes(entry.slug)))) {
    if (stopping) break
    console.log(`CAPTURE ${entry.slug}`)
    const project = { id: entry.slug, name: entry.slug, directory: path.join(workspace, entry.directory), script: 'dev', port: null }
    let source = entry.online
    let managed = false
    try {
      const info = await inspectProject(workspace, project.directory)
      if (entry.icon) {
        const icon = path.join(info.directory, entry.icon)
        if (existsSync(icon)) await copyFile(icon, path.join(output, `${entry.slug}-icon${path.extname(icon)}`))
      }
      const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'reduce' })
      const page = await context.newPage()
      if (entry.blockDevices) await page.routeWebSocket('**', () => {})
      if (source) {
        try {
          const response = await page.goto(source, { waitUntil: 'domcontentloaded', timeout: 30000 })
          if (!response?.ok()) throw new Error(`Online returned ${response?.status()}`)
        } catch (error) { console.log(`Online unavailable, trying local: ${error.message}`); source = null }
      }
      if (!source) {
        await runtime.start(project)
        managed = true
        const deadline = Date.now() + 60000
        while (Date.now() < deadline && !stopping) {
          const status = await runtime.status(project.id)
          if (status.state === 'error') throw new Error(status.logs.slice(-12).join('\n'))
          if (status.url) { source = status.url + (entry.route || ''); break }
          await new Promise(resolve => setTimeout(resolve, 250))
        }
        if (!source) throw new Error('Local server was not ready')
        const response = await page.goto(source, { waitUntil: 'domcontentloaded', timeout: 120000 })
        if (!response?.ok()) throw new Error(`Local returned ${response?.status()}`)
      }
      await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
      if (info.framework === 'flutter') await page.waitForSelector('flutter-view', { timeout: 30000 })
      await page.evaluate(() => document.fonts.ready)
      await page.locator('body').waitFor()
      // Keep only the app, not the Next.js developer indicator.
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
      const title = await page.title()
      const text = await page.locator('body').innerText()
      if (/Application error:|Internal Server Error|This site can.t be reached/.test(text)) throw new Error('Application error page; refusing to use it as a cover')
      await page.screenshot({ path: path.join(output, `${entry.slug}.png`), animations: 'disabled' })
      if (entry.iconClip) await page.screenshot({ path: path.join(output, `${entry.slug}-icon.png`), clip: entry.iconClip, animations: 'disabled' })
      report.push({ slug: entry.slug, captured: true, source, title, capturedAt: new Date().toISOString() })
      console.log(`SAVED ${entry.slug}.png — ${title}`)
      await context.close()
    } catch (error) {
      report.push({ slug: entry.slug, captured: false, error: error.message.slice(0, 1000) })
      console.error(`FAILED ${entry.slug}: ${error.message}`)
    } finally {
      if (managed) await runtime.stop(project.id).catch(error => console.error(error.message))
    }
  }
  await writeFile(path.join(output, only ? `capture-${only}.json` : onlineOnly ? 'capture-online.json' : newOnly ? 'capture-new.json' : 'capture-report.json'), JSON.stringify(report, null, 2))
} finally { await close() }
