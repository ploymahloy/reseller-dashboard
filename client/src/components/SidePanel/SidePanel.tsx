import {
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'

import { Button } from '@/components/Button'
import { CloseIcon, Icon } from '@/components/Icon'
import { cx } from '@/utils/cx'

type SidePanelProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  className?: string
}

export const SidePanel = ({ open, onClose, title, children, className }: SidePanelProps) => {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return

    previouslyFocused.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null

    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current
      if (!panel) return
      const focusable = panel.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      ;(focusable ?? panel).focus()
    })

    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'

    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = overflow
      previouslyFocused.current?.focus()
    }
  }, [open])

  if (!open) return null

  const onBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-neutral-950/40"
      onClick={onBackdropClick}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          'flex h-dvh w-full max-w-[min(100%,36rem)] flex-col border-l border-border bg-surface font-sans text-fg outline-none',
          className,
        )}
      >
        <div className="flex shrink-0 items-start gap-3 border-b border-border p-4">
          <h2 id={titleId} className="min-w-0 flex-1 text-title">
            {title}
          </h2>
          <SidePanelClose onClose={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </div>
    </div>
  )
}

const SidePanelClose = ({
  onClose,
  className,
  onClick,
  'aria-label': ariaLabel = 'Close',
  ...props
}: Omit<ComponentProps<typeof Button>, 'children' | 'variant'> & { onClose: () => void }) => {
  return (
    <Button
      {...props}
      variant="ghost"
      className={cx('size-9 px-0!', className)}
      aria-label={ariaLabel}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) onClose()
      }}
    >
      <Icon size="sm">
        <CloseIcon />
      </Icon>
    </Button>
  )
}
