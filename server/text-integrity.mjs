import content from '../shared/project-content.json' with { type: 'json' }

export function isCorruptedText(value) {
  if (typeof value !== 'string') return false
  const text = value.replace(/\s/g, '')
  return value.includes('\uFFFD') || (text.length >= 6 && (text.match(/\?/g)?.length || 0) / text.length > .5)
}

export function isHydroProject(project) {
  return /^hydro\s*vision/i.test(project.name || '') || /(^|\/)flood_warning_651463053_web$/i.test((project.directory || '').replaceAll('\\', '/'))
}

export function repairProjectMetadata(project) {
  const result = { ...project }
  if (isHydroProject(project) && (!project.description || isCorruptedText(project.description))) result.description = content.hydro.description
  if (!['web', 'mobile'].includes(project.projectType)) result.projectType = project.artifactPath || ['flutter', 'android'].includes(project.framework) ? 'mobile' : 'web'
  return result
}
