import type { RefObject } from 'react'

export {}

declare module 'react' {
  interface HTMLAttributes<T> {
    'data-state'?: 'hover' | 'active' | 'focus'
  }
}

declare module 'use-line-clamp' {
  export default function useLineClamp<T extends HTMLElement>(
    ref: RefObject<T | null>,
    options: { lines: number },
  ): boolean
}
