import { existsSync } from 'node:fs'
import path from 'node:path'

// Curated assets are snapshots, not live requests to every project on each page load.
export const visualNames = {
  arcana: 'arcana',
  balanz: 'balanz',
  'loot-craft': 'loot-craft',
  portfolio: 'portfolio',
  'smart-expense': 'smart-expense',
  syncspace: 'syncspace',
  flood_warning_651463053_web: 'hydro',
  shwe_flash: 'shwe-flash',
  bedscale: 'bedscale',
  'fall-detection': 'fall-detection',
}

export function projectVisuals(packageName, publicDirectory) {
  const slug = visualNames[packageName]
  if (!slug) return {}
  const result = {}
  for (const [key, suffixes] of [
    ['coverUrl', ['.png', '.webp']],
    ['iconUrl', ['-icon.png', '-icon.svg', '-icon.ico']],
  ]) {
    for (const suffix of suffixes) {
      const filename = `${slug}${suffix}`
      if (existsSync(path.join(publicDirectory, 'project-covers', filename))) {
        result[key] = `/project-covers/${filename}`
        break
      }
    }
  }
  return result
}
