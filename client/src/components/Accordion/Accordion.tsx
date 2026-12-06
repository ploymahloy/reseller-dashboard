import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { cx } from '@/utils/cx'
import { focusRing } from '@/components/styles'
import { ChevronDownIcon, Icon } from '@/components/Icon'

type AccordionType = 'single' | 'multiple'

type AccordionContextValue = {
  type: AccordionType
  openValues: string[]
  toggle: (value: string) => void
  baseId: string
}

const AccordionContext = createContext<AccordionContextValue | null>(null)

const useAccordion = () => {
  const context = useContext(AccordionContext)
  if (!context) {
    throw new Error('Accordion components must be used within Accordion')
  }
  return context
}

type AccordionItemContextValue = {
  value: string
  open: boolean
}

const AccordionItemContext = createContext<AccordionItemContextValue | null>(null)

const useAccordionItem = () => {
  const context = useContext(AccordionItemContext)
  if (!context) {
    throw new Error('AccordionTrigger and AccordionContent must be used within AccordionItem')
  }
  return context
}

type AccordionProps = {
  type?: AccordionType
  value?: string | string[]
  defaultValue?: string | string[]
  onValueChange?: (value: string | string[]) => void
  children: ReactNode
  className?: string
}

const toArray = (value: string | string[] | undefined): string[] => {
  if (value === undefined) return []
  if (typeof value === 'string') return value === '' ? [] : [value]
  return value
}

export const Accordion = ({
  type = 'single',
  value,
  defaultValue,
  onValueChange,
  children,
  className,
}: AccordionProps) => {
  const [uncontrolled, setUncontrolled] = useState(() => toArray(defaultValue))
  const baseId = useId()
  const openValues = value !== undefined ? toArray(value) : uncontrolled

  const toggle = (next: string) => {
    let result: string[]
    if (type === 'single') {
      result = openValues.includes(next) ? [] : [next]
    } else {
      result = openValues.includes(next)
        ? openValues.filter((entry) => entry !== next)
        : [...openValues, next]
    }

    if (value === undefined) setUncontrolled(result)
    onValueChange?.(type === 'single' ? (result[0] ?? '') : result)
  }

  return (
    <AccordionContext.Provider value={{ type, openValues, toggle, baseId }}>
      <div className={cx('min-w-0 divide-y divide-border rounded-lg border border-border bg-surface font-sans', className)}>
        {children}
      </div>
    </AccordionContext.Provider>
  )
}

type AccordionItemProps = {
  value: string
  children: ReactNode
  className?: string
}

export const AccordionItem = ({ value, children, className }: AccordionItemProps) => {
  const accordion = useAccordion()
  const open = accordion.openValues.includes(value)

  return (
    <AccordionItemContext.Provider value={{ value, open }}>
      <div className={cx('min-w-0', className)} data-open={open ? '' : undefined}>
        {children}
      </div>
    </AccordionItemContext.Provider>
  )
}

type AccordionTriggerProps = ComponentProps<'button'>

export const AccordionTrigger = ({ className, children, onClick, ...props }: AccordionTriggerProps) => {
  const accordion = useAccordion()
  const item = useAccordionItem()
  const triggerId = `${accordion.baseId}-trigger-${item.value}`
  const contentId = `${accordion.baseId}-content-${item.value}`

  return (
    <h3 className="m-0">
      <button
        {...props}
        type="button"
        id={triggerId}
        aria-expanded={item.open}
        aria-controls={contentId}
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented) accordion.toggle(item.value)
        }}
        className={cx(
          'flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left font-sans text-[length:var(--text-body)] leading-[var(--text-body--line-height)] font-medium text-fg',
          focusRing,
          'hover:bg-neutral-100 active:bg-neutral-200',
          'dark:hover:bg-neutral-800 dark:active:bg-neutral-700',
          'data-[state=hover]:bg-neutral-100 data-[state=active]:bg-neutral-200',
          'dark:data-[state=hover]:bg-neutral-800 dark:data-[state=active]:bg-neutral-700',
          className,
        )}
      >
        <span className="min-w-0 wrap-break-word">{children}</span>
        <Icon
          className={cx(
            'size-5 shrink-0 text-fg-muted transition-transform duration-150',
            item.open && 'rotate-180',
          )}
        >
          <ChevronDownIcon />
        </Icon>
      </button>
    </h3>
  )
}

type AccordionContentProps = ComponentProps<'div'>

export const AccordionContent = ({ className, children, ...props }: AccordionContentProps) => {
  const accordion = useAccordion()
  const item = useAccordionItem()
  const triggerId = `${accordion.baseId}-trigger-${item.value}`
  const contentId = `${accordion.baseId}-content-${item.value}`

  return (
    <div
      {...props}
      id={contentId}
      role="region"
      aria-labelledby={triggerId}
      hidden={!item.open}
      className={cx('px-4 pb-4 text-body text-fg', className)}
    >
      {children}
    </div>
  )
}
