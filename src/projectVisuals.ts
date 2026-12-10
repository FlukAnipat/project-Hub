import type { Project } from './types'

const catalog: Record<string, string> = {
  arcana: 'arcana',
  balanz: 'balanz',
  'hydro vision plus': 'hydro',
  flood_warning_651463053_web: 'hydro',
  'loot & craft': 'loot-craft',
  'loot & craft rpg': 'loot-craft',
  portfolio: 'portfolio',
  'smart expense': 'smart-expense',
  syncspace: 'syncspace',
  shwe_flash: 'shwe-flash',
  'shwe flash': 'shwe-flash',
  bedscale: 'bedscale',
  'fall detection': 'fall-detection',
  'fall-detection': 'fall-detection',
}

// Resolve supplied artwork at render time as well, so an already-running Hub
// immediately shows pictures even before its backend migration has restarted.
export function projectVisuals(project: Pick<Project, 'name'> & { directory?: string; coverUrl?: string; iconUrl?: string }) {
  const folderName = project.directory?.split(/[\\/]/).filter(Boolean).pop()?.toLowerCase() || ''
  const knownDashboard = /\/fall-detection\/dashboard$/i.test((project.directory || '').replaceAll('\\', '/'))
  const slug = (knownDashboard ? 'fall-detection' : '') || catalog[folderName] || catalog[project.name.toLowerCase()]
  return {
    coverUrl: project.coverUrl || (slug ? `/project-covers/${slug}.png` : ''),
    iconUrl: project.iconUrl || (slug ? `/project-covers/${slug}-icon.${['loot-craft'].includes(slug) ? 'svg' : 'png'}` : ''),
  }
}
