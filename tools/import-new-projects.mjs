import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from '../server/store.mjs'
import { scanProjects, validateProject } from '../server/projects.mjs'
import { candidateInput, newProjectPresets } from '../server/new-projects.mjs'
import { projectVisuals } from '../server/visuals.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const workspace = process.env.HUB_WORKSPACE || path.join(root, '..')
const store = createStore(process.env.HUB_DATA_DIR || path.join(root, 'data'))
try {
  const found = await scanProjects(workspace, root)
  for (const item of found) {
    if (!newProjectPresets[item.packageName]) continue
    const existing = store.list().find(project => (item.directory && project.directory?.toLowerCase() === item.directory.toLowerCase()) || (item.artifactPath && project.artifactPath === item.artifactPath))
    if (existing) { console.log(`มีในระบบแล้ว: ${existing.name}`); continue }
    const project = store.save({
      ...validateProject({ ...candidateInput(item), ...projectVisuals(item.packageName, path.join(root, 'public')) }),
      framework: item.framework, launchable: item.launchable, projectType: item.projectType,
      artifactName: item.artifactName, artifactSize: item.artifactSize,
    })
    console.log(`เพิ่มแล้ว: ${project.name}${project.artifactPath ? ' · พร้อมไฟล์ APK' : ''}`)
  }
  store.markMigration('native-and-static-projects-v1')
} finally { store.close() }
