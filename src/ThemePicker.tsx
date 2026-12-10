import { useEffect, useLayoutEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'

type Theme = 'light' | 'dark' | 'system'
const key = 'project-hub-theme'
const valid = (value: string | null): Theme => value === 'light' || value === 'dark' ? value : 'system'
const choices = [
  { value: 'light' as const, label: 'Light mode', Icon: Sun },
  { value: 'dark' as const, label: 'Dark mode', Icon: Moon },
  { value: 'system' as const, label: 'ตามระบบ', Icon: Monitor },
]

export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => {
    try { return valid(localStorage.getItem(key)) } catch { return 'system' }
  })

  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const resolved = theme === 'system' ? media.matches ? 'dark' : 'light' : theme
      document.documentElement.dataset.theme = resolved
      document.documentElement.style.colorScheme = resolved
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0d101b' : '#f2f4fb')
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])

  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) setTheme(valid(event.newValue)) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  return <div className="theme-picker" role="group" aria-label="โหมดสี">
    {choices.map(({ value, label, Icon }) => <button
      key={value}
      className={theme === value ? 'theme-selected' : ''}
      aria-label={label}
      title={label}
      aria-pressed={theme === value}
      onClick={() => {
        setTheme(value)
        try { localStorage.setItem(key, value) } catch { /* Theme still works when storage is unavailable. */ }
      }}
    ><Icon size={16} strokeWidth={1.8} /></button>)}
  </div>
}
