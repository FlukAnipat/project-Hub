import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

// Rasterize the same vector used in the UI; no external image service required.
const publicDir = new URL('../public/', import.meta.url)
const svg = await readFile(new URL('favicon.svg', publicDir), 'utf8')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const size of [32, 180, 192, 512]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${svg}`)
    const name = size === 180 ? 'apple-touch-icon.png' : `icon-${size}.png`
    await page.screenshot({ path: fileURLToPath(new URL(name, publicDir)), omitBackground: true })
  }
  const png = await readFile(new URL('icon-32.png', publicDir))
  const header = Buffer.alloc(22)
  header.writeUInt16LE(1, 2) // Icon, one PNG entry.
  header.writeUInt16LE(1, 4)
  header[6] = 32
  header[7] = 32
  header.writeUInt16LE(1, 10)
  header.writeUInt16LE(32, 12)
  header.writeUInt32LE(png.length, 14)
  header.writeUInt32LE(22, 18)
  await writeFile(new URL('favicon.ico', publicDir), Buffer.concat([header, png]))
  console.log('Generated favicon.ico, PNG icons (32/192/512) and Apple touch icon.')
} finally { await browser.close() }
