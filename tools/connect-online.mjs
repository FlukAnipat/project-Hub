import { onlineProjects } from '../server/online-projects.mjs'

const base = process.env.HUB_URL || 'http://127.0.0.1:4310'
const sessionResponse = await fetch(`${base}/api/session`)
if (!sessionResponse.ok) throw new Error('เชื่อมต่อ Project Hub ไม่สำเร็จ')
const session = await sessionResponse.json()
const projects = await (await fetch(`${base}/api/projects`)).json()
const packageNames = { arcana: 'arcana', balanz: 'balanz', portfolio: 'portfolio', 'smart expense': 'smart-expense', 'hydro vision plus': 'flood_warning_651463053_web' }

for (const project of projects) {
  if (project.onlineUrl) continue
  const key = packageNames[project.name.toLowerCase()]
  const onlineUrl = onlineProjects[key]
  if (!onlineUrl) continue
  const verified = await fetch(onlineUrl)
  if (!verified.ok) { console.log(`ยังไม่เชื่อม ${project.name}: HTTP ${verified.status}`); continue }
  const response = await fetch(`${base}/api/projects/${project.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Token': session.token },
    body: JSON.stringify({ ...project, onlineUrl }),
  })
  if (!response.ok) throw new Error(`บันทึกลิงก์ ${project.name} ไม่สำเร็จ`)
  console.log(`เชื่อมออนไลน์แล้ว: ${project.name} → ${onlineUrl}`)
}
