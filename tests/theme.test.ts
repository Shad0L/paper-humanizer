import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import {
  THEME_STORAGE_KEY,
  THEME_COLORS,
  readStoredTheme,
  resolveTheme,
  initTheme,
  setThemeMode,
  useThemeStore,
} from '../src/core/theme'
import { ThemeToggle } from '../src/components/ThemeToggle'

function createMockMatchMedia(initialDark: boolean) {
  let matches = initialDark
  const listeners = new Set<(event: MediaQueryListEvent) => void>()

  const mql = {
    media: '(prefers-color-scheme: dark)',
    get matches() {
      return matches
    },
    onchange: null,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener)
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener)
    },
    addListener: (listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener)
    },
    removeListener: (listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener)
    },
    dispatchEvent: () => true,
  } as unknown as MediaQueryList

  const stub = vi.fn(() => mql)
  vi.stubGlobal('matchMedia', stub)

  return {
    setDark(next: boolean) {
      matches = next
      const evt = { matches: next, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent
      for (const listener of listeners) listener(evt)
    },
    listenerCount: () => listeners.size,
  }
}

let container: HTMLDivElement
let root: Root | null = null
let disposeTheme: (() => void) | null = null

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  document.head.innerHTML = '<meta name="theme-color" content="#f6f8fc" />'
  container = document.createElement('div')
  document.body.innerHTML = ''
  document.body.appendChild(container)
})

afterEach(() => {
  root?.unmount()
  root = null
  disposeTheme?.()
  disposeTheme = null
  vi.unstubAllGlobals()
})

describe('theme system', () => {
  it('defaults to system mode and reacts live to matchMedia changes', () => {
    const mm = createMockMatchMedia(false)
    expect(readStoredTheme()).toBe('system')

    disposeTheme = initTheme()
    expect(useThemeStore.getState().mode).toBe('system')
    expect(useThemeStore.getState().resolved).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      THEME_COLORS.light,
    )

    // System switches to dark -> updates immediately
    mm.setDark(true)
    expect(useThemeStore.getState().resolved).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      THEME_COLORS.dark,
    )

    // System switches back to light -> updates immediately
    mm.setDark(false)
    expect(useThemeStore.getState().resolved).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('persists explicit light/dark/system choices and ignores OS changes when overridden', () => {
    const mm = createMockMatchMedia(false)
    disposeTheme = initTheme()

    setThemeMode('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(useThemeStore.getState().resolved).toBe('dark')

    // System change does not override explicit dark
    mm.setDark(false)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

    setThemeMode('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    mm.setDark(true)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    // Switching back to system picks up current OS preference (dark)
    setThemeMode('system')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')
    expect(resolveTheme('system')).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('allows switching between system, light, and dark via ThemeToggle popover', () => {
    createMockMatchMedia(false)
    disposeTheme = initTheme()

    root = createRoot(container)
    flushSync(() => root!.render(createElement(ThemeToggle)))

    const trigger = container.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement
    expect(trigger).toBeTruthy()
    flushSync(() => trigger.click())

    const menu = container.querySelector('[role="menu"]')
    expect(menu).toBeTruthy()
    const items = Array.from(menu!.querySelectorAll('[role="menuitemradio"]')) as HTMLButtonElement[]
    expect(items).toHaveLength(3)

    // Select dark
    const darkItem = items.find((el) => el.textContent?.includes('深色'))!
    flushSync(() => darkItem.click())
    expect(useThemeStore.getState().mode).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(container.querySelector('[role="menu"]')).toBeNull()

    // Reopen and select system
    flushSync(() => trigger.click())
    const systemItem = Array.from(container.querySelectorAll('[role="menuitemradio"]')).find(
      (el) => el.textContent?.includes('跟随系统'),
    ) as HTMLButtonElement
    flushSync(() => systemItem.click())
    expect(useThemeStore.getState().mode).toBe('system')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})
