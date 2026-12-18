import { createContext, useContext, useId, useRef, useState, type ComponentProps, type ElementType, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'

import { cx } from '@/utils/cx'
import { Button } from '@/components/Button'
import { CloseIcon, Icon, MenuIcon } from '@/components/Icon'
import { focusRing } from '@/components/styles'

const NavMenuContext = createContext<(() => void) | null>(null)

const itemClass = cx(
  'inline-flex h-9 cursor-pointer items-center gap-2 rounded-md px-3 font-sans text-[length:var(--text-body)] leading-[var(--text-body--line-height)] font-medium whitespace-nowrap no-underline',
  focusRing,
)

const idleClass = cx(
  'text-fg-muted',
  'hover:bg-neutral-100 hover:text-fg active:bg-neutral-200 active:text-fg',
  'dark:hover:bg-neutral-800 dark:active:bg-neutral-700',
  'data-[state=hover]:bg-neutral-100 data-[state=hover]:text-fg data-[state=active]:bg-neutral-200 data-[state=active]:text-fg',
  'dark:data-[state=hover]:bg-neutral-800 dark:data-[state=active]:bg-neutral-700',
)

type NavItemProps = ComponentProps<'a'> & {
  current?: boolean
  as?: ElementType
  to?: string
  end?: boolean
}

export const NavItem = ({ current = false, className, onClick, as: Component = 'a', ...props }: NavItemProps) => {
  const closeMenu = useContext(NavMenuContext)

  return (
    <Component
      {...props}
      aria-current={current ? 'page' : undefined}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event)
        if (!event.defaultPrevented) closeMenu?.()
      }}
      className={cx(itemClass, current ? 'bg-neutral-100 text-fg dark:bg-neutral-800' : idleClass, className)}
    />
  )
}

type TopBarProps = ComponentProps<'header'> & {
  wordmark: ReactNode
  label: string
  actions?: ReactNode
  utility?: ReactNode
  menuUtility?: ReactNode
}

export const TopBar = ({ wordmark, label, actions, utility, menuUtility, className, children, onKeyDown, ...props }: TopBarProps) => {
  const [open, setOpen] = useState(false)
  const navId = useId()
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const closeMenu = () => setOpen(false)

  const onHeaderKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented || !open || event.key !== 'Escape') return
    closeMenu()
    menuButtonRef.current?.focus()
  }

  return (
    <header
      {...props}
      onKeyDown={onHeaderKeyDown}
      className={cx('border-b border-border bg-surface font-sans', className)}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 px-4 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="text-title flex h-14 items-center">{wordmark}</div>
        <div className="flex h-14 items-center justify-end gap-2 lg:col-start-3">
          {utility ? <div className="hidden lg:flex lg:items-center">{utility}</div> : null}
          {actions}
          <div className="lg:hidden">
            <Button
              ref={menuButtonRef}
              variant="ghost"
              className="size-9 px-0!"
              aria-expanded={open}
              aria-controls={navId}
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen((value) => !value)}
            >
              <Icon size="sm">{open ? <CloseIcon /> : <MenuIcon />}</Icon>
            </Button>
          </div>
        </div>
        <nav
          id={navId}
          aria-label={label}
          data-open={open ? '' : undefined}
          className={cx(
            'col-span-full -mx-4 hidden flex-col justify-center gap-2 border-t border-border px-4 py-3 [&_a]:w-full',
            'data-open:flex',
            'lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:mx-0 lg:flex lg:flex-row lg:items-center lg:gap-1 lg:border-0 lg:p-0 lg:[&_a]:w-auto',
          )}
        >
          <NavMenuContext.Provider value={closeMenu}>
            {children}
            {menuUtility ? (
              <div className="lg:hidden [&_button]:w-full" onClick={closeMenu}>
                {menuUtility}
              </div>
            ) : null}
          </NavMenuContext.Provider>
        </nav>
      </div>
    </header>
  )
}

type SidebarProps = ComponentProps<'nav'> & {
  label: string
}

export const Sidebar = ({ label, className, children, ...props }: SidebarProps) => {
  return (
    <nav
      {...props}
      aria-label={label}
      className={cx(
        'flex w-56 flex-col gap-1 border-r border-border bg-surface p-3 font-sans [&_a]:w-full',
        className,
      )}
    >
      {children}
    </nav>
  )
}
