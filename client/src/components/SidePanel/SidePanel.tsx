import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'

import { Button } from '@/components/Button'
import { CloseIcon, Icon } from '@/components/Icon'
import { cx } from '@/utils/cx'

const DEFAULT_WIDTH = 576
const MIN_WIDTH = 320
const MAX_VIEWPORT_GAP = 48
const WIDTH_STORAGE_KEY = 'reseller-dashboard.side-panel.width'

type SidePanelProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  className?: string
  fitContent?: boolean
}

const clampWidth = (width: number) => {
  const max = Math.max(MIN_WIDTH, window.innerWidth - MAX_VIEWPORT_GAP)
  return Math.min(max, Math.max(MIN_WIDTH, width))
}

const readStoredWidth = (): number => {
  try {
    const raw = localStorage.getItem(WIDTH_STORAGE_KEY)
    if (raw === null) return DEFAULT_WIDTH
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? clampWidth(parsed) : DEFAULT_WIDTH
  } catch {
    return DEFAULT_WIDTH
  }
}

const writeStoredWidth = (width: number) => {
  try {
    localStorage.setItem(WIDTH_STORAGE_KEY, String(Math.round(width)))
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export const SidePanel = ({ open, onClose, title, children, className, fitContent = false }: SidePanelProps) => {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)
  const [width, setWidth] = useState(readStoredWidth)
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null)

  useEffect(() => {
    if (fitContent) return
    writeStoredWidth(width)
  }, [fitContent, width])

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
        ; (focusable ?? panel).focus()
    })

    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'

    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = overflow
      previouslyFocused.current?.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return

    const onResize = () => {
      setWidth((current) => clampWidth(current))
    }

    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open])

  const onResizePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragRef.current = { startX: event.clientX, startWidth: width }
    event.currentTarget.setPointerCapture(event.pointerId)
  }, [width])

  const onResizePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const next = drag.startWidth + (drag.startX - event.clientX)
    setWidth(clampWidth(next))
  }, [])

  const onResizePointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }, [])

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
        style={fitContent ? undefined : { width }}
        className={cx(
          'relative flex h-dvh max-w-full flex-col border-l border-border bg-surface font-sans text-fg outline-none',
          fitContent && 'w-max max-w-[calc(100vw-48px)]',
          className,
        )}
      >
        {fitContent ? null : (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize panel"
            aria-valuenow={Math.round(width)}
            aria-valuemin={MIN_WIDTH}
            tabIndex={0}
            onPointerDown={onResizePointerDown}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            onPointerCancel={onResizePointerUp}
            onKeyDown={(event) => {
              const step = event.shiftKey ? 48 : 16
              if (event.key === 'ArrowLeft') {
                event.preventDefault()
                setWidth((current) => clampWidth(current + step))
              } else if (event.key === 'ArrowRight') {
                event.preventDefault()
                setWidth((current) => clampWidth(current - step))
              } else if (event.key === 'Home') {
                event.preventDefault()
                setWidth(clampWidth(window.innerWidth - MAX_VIEWPORT_GAP))
              } else if (event.key === 'End') {
                event.preventDefault()
                setWidth(MIN_WIDTH)
              }
            }}
            className={cx(
              'absolute top-0 bottom-0 left-0 z-10 w-3 -translate-x-1/2 cursor-col-resize touch-none',
              'before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-border',
              'hover:before:bg-brand-fg focus-visible:before:bg-brand-fg',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
            )}
          />
        )}
        <div className="flex shrink-0 items-start gap-3 border-b border-border p-4">
          <h2 id={titleId} className="min-w-0 flex-1 text-title">
            {title}
          </h2>
          <SidePanelClose onClose={onClose} />
        </div>
        <div className={cx(
          'min-h-0 flex-1 overflow-y-auto p-4 pb-[env(safe-area-inset-bottom)]',
          fitContent && 'w-max max-w-full',
        )}>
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
