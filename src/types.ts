export type Color = 'sage' | 'blue' | 'peach' | 'violet' | 'rose' | 'sand' | 'mint'
export type Project = {
  id: string
  name: string
  description: string
  directory: string
  onlineUrl: string
  coverUrl: string
  iconUrl: string
  category: string
  color: Color
  tags: string[]
  pinned: boolean
  script: string
  port: number | null
  framework: string
  artifactPath?: string
  artifactName?: string
  artifactSize?: number
  projectType?: 'mobile' | 'web'
  launchable?: boolean
  createdAt: string
  updatedAt: string
}
export type Run = { state: 'stopped' | 'starting' | 'running' | 'stopping' | 'error'; logs: string[]; url: string | null; port?: number; canStop?: boolean }
export type Candidate = { directory: string; name: string; tags: string[]; framework: string; scripts: string[]; imported: boolean; artifactPath?: string; artifactName?: string; artifactSize?: number; projectType?: 'mobile' | 'web'; launchable?: boolean }
export type Draft = Omit<Project, 'id' | 'createdAt' | 'updatedAt' | 'framework'>
export const canPreviewProject = (project: Pick<Project, 'directory' | 'launchable'>) => Boolean(project.directory) && project.launchable !== false
