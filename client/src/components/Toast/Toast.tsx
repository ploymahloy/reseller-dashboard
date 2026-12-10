import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cx } from '@/utils/cx'
import { Alert, type AlertVariant } from '@/components/Alert'

const opaqueSurfaces: Record<AlertVariant, string> = {
  neutral: 'bg-neutral-100! dark:bg-neutral-800!',
  success: 'bg-success-100! dark:bg-success-900!',
  warning: 'bg-warning-100! dark:bg-warning-900!',
  error: 'bg-error-100! dark:bg-error-900!',
  info: 'bg-info-100! dark:bg-info-900!',
}

type ToastProps = {
  open: boolean
  onDismiss: () => void
  onHold?: () => void
  onRelease?: () => void
  variant?: AlertVariant
  title?: ReactNode
  children: ReactNode
  className?: string
}

const holdsFocus = (current: HTMLDivElement, related: EventTarget | null) =>
  related instanceof Node && current.contains(related)

const hidePopover = (node: HTMLDivElement) => {
  if (!node.isConnected || !node.matches(':popover-open')) return
  node.hidePopover()
}

export const Toast = ({ open, onDismiss, onHold, onRelease, variant = 'neutral', title, children, className }: ToastProps) => {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (!open) {
      hidePopover(node)
      return
    }
    if (!node.matches(':popover-open')) node.showPopover()
    return () => hidePopover(node)
  }, [open])

  return (
    <div
      ref={ref}
      // A manual popover sits in the top layer, above an open modal dialog.
      popover="manual"
      className={cx(
        'fixed top-auto right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] left-auto z-50 m-0 h-auto w-[min(100%-2rem,22rem)] overflow-visible border-0 bg-transparent p-0',
        className,
      )}
      onMouseEnter={onHold}
      onMouseLeave={onRelease}
      onFocus={(event) => {
        if (holdsFocus(event.currentTarget, event.relatedTarget)) return
        onHold?.()
      }}
      onBlur={(event) => {
        if (holdsFocus(event.currentTarget, event.relatedTarget)) return
        onRelease?.()
      }}
    >
      <Alert
        variant={variant}
        title={title}
        onDismiss={onDismiss}
        className={opaqueSurfaces[variant]}
      >
        {children}
      </Alert>
    </div>
  )
}
