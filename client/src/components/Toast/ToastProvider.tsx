import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { AlertVariant } from '@/components/Alert'
import { Toast } from './Toast'

type ToastMessage = {
  variant: AlertVariant
  title: string
  body: string
}

type ToastContextValue = {
  showToast: (message: ToastMessage) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const AUTO_DISMISS_MS = 3000

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [message, setMessage] = useState<ToastMessage | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismiss = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setMessage(null)
  }, [])

  const showToast = useCallback((next: ToastMessage) => {
    if (timerRef.current !== null) clearTimeout(timerRef.current)
    setMessage(next)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      setMessage(null)
    }, AUTO_DISMISS_MS)
  }, [])

  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current)
  }, [])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <Toast
        open={message !== null}
        onDismiss={dismiss}
        variant={message?.variant ?? 'neutral'}
        title={message?.title}
      >
        {message?.body}
      </Toast>
    </ToastContext.Provider>
  )
}

export const useToast = () => {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return context
}
