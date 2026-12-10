import { useEffect, useRef } from 'react'

/** Animate decorative layers only; controls keep a stable hit area. */
export function useDepthEffect<T extends HTMLElement>(disabled = false) {
  const ref = useRef<T>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const media = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    let frame = 0
    let x = 0, y = 0
    function reset() {
      cancelAnimationFrame(frame)
      frame = 0
      element!.removeAttribute('data-depth-active')
      for (const property of ['--depth-x', '--depth-y', '--light-x', '--light-y']) element!.style.removeProperty(property)
    }
    function move(event: PointerEvent) {
      if (disabled || !media.matches || event.pointerType !== 'mouse' || element!.matches(':focus-within')) { reset(); return }
      const bounds = element!.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
      y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        element!.style.setProperty('--depth-x', `${(y - .5) * -8}deg`)
        element!.style.setProperty('--depth-y', `${(x - .5) * 10}deg`)
        element!.style.setProperty('--light-x', `${x * 100}%`)
        element!.style.setProperty('--light-y', `${y * 100}%`)
        element!.setAttribute('data-depth-active', 'true')
      })
    }
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', reset)
    element.addEventListener('pointerdown', reset)
    element.addEventListener('focusin', reset)
    media.addEventListener('change', reset)
    return () => {
      reset()
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', reset)
      element.removeEventListener('pointerdown', reset)
      element.removeEventListener('focusin', reset)
      media.removeEventListener('change', reset)
    }
  }, [disabled])

  return ref
}
