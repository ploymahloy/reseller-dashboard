import { useEffect, useState } from 'react'

const DEFAULT_DELAY_MS = 300

/**
 * Returns `value` after it has stayed unchanged for `delayMs` (200–500 recommended).
 * Updates immediately on the first render.
 */
export const useDebouncedValue = <T,>(value: T, delayMs = DEFAULT_DELAY_MS): T => {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])

  return debounced
}
