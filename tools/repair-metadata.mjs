import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import { createStore } from '../server/store.mjs'
import { repairProjectMetadata } from '../server/text-integrity.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const data = process.env.HUB_DATA_DIR || path.join(root, 'data')
const store = createStore(data)
try {
  const changes = store.list().map(before => ({ before, after: repairProjectMetadata(before) })).filter(({ before, after }) => JSON.stringify(before) !== JSON.stringify(after))
  if (changes.length) {
    await mkdir(path.join(data, 'repairs'), { recursive: true })
    await writeFile(path.join(data, 'repairs', `metadata-${Date.now()}.json`), JSON.stringify(changes.map(item => item.before), null, 2), { encoding: 'utf8', flag: 'wx' })
    for (const { after } of changes) { store.save(after); console.log(`แก้ไขข้อมูลแล้ว: ${after.name}`) }
  } else console.log('ข้อมูลข้อความและประเภทถูกต้องแล้ว')
} finally { store.close() }
