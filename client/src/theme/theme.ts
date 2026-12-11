export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'reseller-dashboard.theme'

export const readStoredTheme = (): Theme => {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    return raw === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export const writeStoredTheme = (theme: Theme) => {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export const applyTheme = (theme: Theme) => {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  writeStoredTheme(theme)
}

export const getDocumentTheme = (): Theme =>
  document.documentElement.classList.contains('dark') ? 'dark' : 'light'
