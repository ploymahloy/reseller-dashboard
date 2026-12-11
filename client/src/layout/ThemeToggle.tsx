import { useState, type ChangeEvent } from 'react'

import { Icon, MoonIcon, SunIcon, Switch } from '@/components'
import { applyTheme, getDocumentTheme, type Theme } from '@/theme/theme'

export const ThemeToggle = () => {
  const [theme, setTheme] = useState<Theme>(getDocumentTheme)

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next: Theme = event.target.checked ? 'dark' : 'light'
    applyTheme(next)
    setTheme(next)
  }

  return (
    <Switch
      label={
        <Icon size="sm">
          {theme === 'dark' ? <MoonIcon /> : <SunIcon />}
        </Icon>
      }
      fieldClassName="!w-auto"
      aria-label="Dark mode"
      checked={theme === 'dark'}
      onChange={onChange}
    />
  )
}
