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
  const remainingRef = useRef(AUTO_DISMISS_MS)
  const startedAtRef = useRef(0)
  const holdsRef = useRef(0)
  const messageRef = useRef(message)

  useEffect(() => {
    messageRef.current = message
  }, [message])

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) return
    clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const dismiss = useCallback(() => {
    clearTimer()
    holdsRef.current = 0
    setMessage(null)
  }, [clearTimer])

  const arm = useCallback(() => {
    clearTimer()
    startedAtRef.current = Date.now()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      holdsRef.current = 0
      setMessage(null)
    }, remainingRef.current)
  }, [clearTimer])

  const showToast = useCallback((next: ToastMessage) => {
    clearTimer()
    remainingRef.current = AUTO_DISMISS_MS
    setMessage(next)
    if (holdsRef.current === 0) arm()
  }, [arm, clearTimer])

  const hold = useCallback(() => {
    holdsRef.current += 1
    if (holdsRef.current !== 1 || timerRef.current === null) return
    remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current))
    clearTimer()
  }, [clearTimer])

  const release = useCallback(() => {
    holdsRef.current = Math.max(0, holdsRef.current - 1)
    if (holdsRef.current !== 0 || messageRef.current === null || timerRef.current !== null) return
    arm()
  }, [arm])

  useEffect(() => () => clearTimer(), [clearTimer])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <Toast
        open={message !== null}
        onDismiss={dismiss}
        onHold={hold}
        onRelease={release}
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
