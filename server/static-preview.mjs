import http from 'node:http'
import path from 'node:path'
import { readFile, realpath, stat } from 'node:fs/promises'

const [directory, entry, port] = process.argv.slice(2)
const root = await realpath(directory)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.bin': 'application/octet-stream' }
const singlePage = entry !== 'index.html' || !process.argv.includes('--assets')
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  const host = req.headers.host?.split(':')[0]
  if (!['127.0.0.1', 'localhost'].includes(host) || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(403); return res.end() }
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`)
    const relative = url.pathname === '/' ? entry : decodeURIComponent(url.pathname).slice(1)
    if (relative.split(/[\\/]/).some(part => part.startsWith('.') || part === '..')) throw new Error('Forbidden')
    // Single-file dashboards never expose siblings, credentials or source folders.
    if (singlePage && relative !== entry) throw new Error('Forbidden')
    const filename = await realpath(path.resolve(root, relative))
    if (!filename.startsWith(root + path.sep) || !(await stat(filename)).isFile()) throw new Error('Forbidden')
    const contentType = types[path.extname(filename).toLowerCase()]
    if (!contentType) throw new Error('Forbidden')
    const data = await readFile(filename)
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch { res.writeHead(404); res.end('Not found') }
})
server.listen(Number(port), '127.0.0.1', () => console.log(`Preview ready on ${port}`))
process.on('SIGTERM', () => server.close())
process.on('SIGINT', () => server.close())
