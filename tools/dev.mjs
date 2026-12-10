import { spawn } from 'node:child_process'

const children = [
  spawn(process.execPath, ['server/index.mjs'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' }),
]
let closing = false
function close() {
  if (closing) return
  closing = true
  if (children[0].connected) children[0].send('shutdown')
  children[1].kill('SIGTERM')
}
for (const child of children) {
  child.on('error', error => { console.error(error); close(); process.exitCode = 1 })
  child.on('exit', code => { close(); if (code) process.exitCode = code })
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
