import type { SVGProps } from 'react'
import { cx } from '@/utils/cx'

type IconSvgProps = SVGProps<SVGSVGElement>

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
}

export const CheckIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export const ChevronDownIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

export const PlusIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  )
}

export const FilterIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z" />
    </svg>
  )
}

export const SortIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M8 19V5" />
      <path d="m5 8 3-3 3 3" />
      <path d="M16 5v14" />
      <path d="m13 16 3 3 3-3" />
    </svg>
  )
}

export const SearchIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

export const MenuIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  )
}

export const CloseIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M18 6 6 18" />
      <path d="M6 6l12 12" />
    </svg>
  )
}

export const FileIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M8 11h6" />
      <path d="M8 14h8" />
      <path d="M8 17h8" />
      <path d="M8 20h4" />
    </svg>
  )
}

export const SpinnerIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} strokeWidth={1.5} className={cx('size-full motion-safe:animate-spin', className)}>
      <circle cx="12" cy="12" r="9" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  )
}

export const SunIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  )
}

export const MoonIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  )
}

export const SettingsIcon = ({ className, ...props }: IconSvgProps) => {
  return (
    <svg {...base} {...props} className={cx('size-full', className)}>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}
