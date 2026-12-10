export function embeddingAllowed(headers, targetUrl, parentOrigin) {
  const target = new URL(targetUrl)
  const frameOptions = (headers.get('x-frame-options') || '').toUpperCase()
  if (frameOptions.includes('DENY')) return false
  if (frameOptions.includes('SAMEORIGIN') && target.origin !== parentOrigin) return false
  const csp = headers.get('content-security-policy') || ''
  const policies = csp.split(',').map(policy => policy.split(';').find(directive => /^\s*frame-ancestors\s/i.test(directive)))
  for (const policy of policies.filter(Boolean)) {
    const sources = policy.trim().split(/\s+/).slice(1)
    const allowed = sources.some(source => {
      if (source === '*') return true
      if (source === "'self'") return target.origin === parentOrigin
      if (source === "'none'") return false
      if (/^https?:$/.test(source)) return new URL(parentOrigin).protocol === source
      if (!source.includes('*')) { try { return new URL(source).origin === parentOrigin } catch { return false } }
      const pattern = source.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')
      try { return new RegExp(`^${pattern}$`, 'i').test(parentOrigin) } catch { return false }
    })
    if (!allowed) return false
  }
  return true
}

export async function checkPreview(targetUrl, parentOrigin) {
  try {
    const target = new URL(targetUrl)
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) throw new Error('Invalid URL')
    let response = await fetch(targetUrl, { method: 'HEAD', signal: AbortSignal.timeout(8000), redirect: 'follow' })
    if ([405, 501].includes(response.status)) response = await fetch(targetUrl, { method: 'GET', signal: AbortSignal.timeout(8000), redirect: 'follow' })
    const available = response.status >= 200 && response.status < 400
    const embeddable = available && embeddingAllowed(response.headers, response.url, parentOrigin)
    await response.body?.cancel()
    return {
      available, embeddable, status: response.status,
      reason: !available ? `เว็บไซต์ตอบกลับด้วยสถานะ ${response.status} กรุณาเปิดแท็บใหม่เพื่อตรวจสอบ` : !embeddable ? 'เว็บไซต์นี้ป้องกันการฝังหน้าเพื่อความปลอดภัย กรุณาเปิดในแท็บใหม่' : '',
    }
  } catch { return { available: false, embeddable: false, status: null, reason: 'ยังติดต่อเว็บตัวอย่างไม่ได้ กรุณาตรวจสอบโปรเจกต์หรือเปิดในแท็บใหม่' } }
}
