import { useCallback, useEffect, useState } from 'react'

export type ThemePref = 'dark' | 'light' | 'system'
const KEY = 'cg.theme'

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'system' ? v : 'dark'
  } catch {
    return 'dark'
  }
}

function resolve(pref: ThemePref): 'dark' | 'light' {
  if (pref === 'system') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  return pref
}

export function applyTheme(pref: ThemePref) {
  const mode = resolve(pref)
  const root = document.documentElement
  root.classList.toggle('dark', mode === 'dark')
  root.classList.toggle('light', mode === 'light')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#09090b' : '#f6f6f8')
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(getThemePref)

  useEffect(() => {
    applyTheme(pref)
    if (pref !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [pref])

  const set = useCallback((next: ThemePref) => {
    localStorage.setItem(KEY, next)
    setPref(next)
  }, [])

  return { pref, setTheme: set, resolved: resolve(pref) }
}
