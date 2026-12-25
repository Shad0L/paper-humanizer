import { create } from 'zustand'

export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'paper_humanizer_theme'

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#f6f8fc',
  dark: '#0f1420',
}

export function readStoredTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // Ignore storage read failures.
  }
  return 'system'
}

export function getSystemTheme(): ResolvedTheme {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
  } catch {
    // Ignore matchMedia errors in restricted environments.
  }
  return 'light'
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? getSystemTheme() : mode
}

export function applyThemeToDom(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', resolved)
  document.documentElement.style.colorScheme = resolved
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved])
}

interface ThemeState {
  mode: ThemeMode
  resolved: ResolvedTheme
}

export const useThemeStore = create<ThemeState>(() => ({
  mode: 'system',
  resolved: 'light',
}))

export function setThemeMode(mode: ThemeMode): ResolvedTheme {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    // Ignore storage write failures.
  }
  const resolved = resolveTheme(mode)
  applyThemeToDom(resolved)
  useThemeStore.setState({ mode, resolved })
  return resolved
}

export function initTheme(): () => void {
  const mode = readStoredTheme()
  const resolved = resolveTheme(mode)
  applyThemeToDom(resolved)
  useThemeStore.setState({ mode, resolved })

  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  const handleChange = () => {
    const currentMode = useThemeStore.getState().mode
    if (currentMode !== 'system') return
    const nextResolved: ResolvedTheme = mediaQuery.matches ? 'dark' : 'light'
    applyThemeToDom(nextResolved)
    useThemeStore.setState({ resolved: nextResolved })
  }

  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }
  mediaQuery.addListener(handleChange)
  return () => mediaQuery.removeListener(handleChange)
}
