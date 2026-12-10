import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { describedBy } from '@/utils/describedBy'
import { cx } from '@/utils/cx'
import { Field, FieldMessages, RequiredMark } from '@/components/Field'

const THUMB = 24

const sliderClass = cx(
  'pointer-events-none absolute inset-x-3 top-0 m-0 h-6 w-auto appearance-none bg-transparent outline-none',
  '[-webkit-appearance:none]',
  '[&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-runnable-track]:appearance-none [&::-webkit-slider-runnable-track]:bg-transparent',
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:mt-0 [&::-webkit-slider-thumb]:box-border [&::-webkit-slider-thumb]:size-6',
  '[&::-webkit-slider-thumb]:[-webkit-appearance:none] [&::-webkit-slider-thumb]:appearance-none',
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-solid',
  '[&::-webkit-slider-thumb]:border-brand-solid [&::-webkit-slider-thumb]:bg-surface [&::-webkit-slider-thumb]:shadow-sm',
  '[&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb:hover]:border-brand-700',
  'dark:[&::-webkit-slider-thumb:hover]:border-brand-500',
  '[&::-moz-range-track]:h-full [&::-moz-range-track]:border-none [&::-moz-range-track]:bg-transparent',
  '[&::-moz-range-progress]:bg-transparent',
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:size-6',
  '[&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-solid',
  '[&::-moz-range-thumb]:border-brand-solid [&::-moz-range-thumb]:bg-surface [&::-moz-range-thumb]:shadow-sm',
  '[&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb:hover]:border-brand-700',
  'dark:[&::-moz-range-thumb:hover]:border-brand-500',
  'focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-focus focus-visible:[&::-webkit-slider-thumb]:ring-offset-2 focus-visible:[&::-webkit-slider-thumb]:ring-offset-canvas',
  'focus-visible:[&::-moz-range-thumb]:ring-2 focus-visible:[&::-moz-range-thumb]:ring-focus focus-visible:[&::-moz-range-thumb]:ring-offset-2 focus-visible:[&::-moz-range-thumb]:ring-offset-canvas',
  'data-[state=focus]:[&::-webkit-slider-thumb]:ring-2 data-[state=focus]:[&::-webkit-slider-thumb]:ring-focus data-[state=focus]:[&::-webkit-slider-thumb]:ring-offset-2 data-[state=focus]:[&::-webkit-slider-thumb]:ring-offset-canvas',
  'data-[state=focus]:[&::-moz-range-thumb]:ring-2 data-[state=focus]:[&::-moz-range-thumb]:ring-focus data-[state=focus]:[&::-moz-range-thumb]:ring-offset-2 data-[state=focus]:[&::-moz-range-thumb]:ring-offset-canvas',
  'aria-[invalid=true]:[&::-webkit-slider-thumb]:border-error-fg aria-[invalid=true]:[&::-moz-range-thumb]:border-error-fg',
  'aria-[invalid=true]:[&::-webkit-slider-thumb:hover]:border-error-fg aria-[invalid=true]:[&::-moz-range-thumb:hover]:border-error-fg',
  'aria-[invalid=true]:focus-visible:[&::-webkit-slider-thumb]:ring-error-fg aria-[invalid=true]:focus-visible:[&::-moz-range-thumb]:ring-error-fg',
  'aria-[invalid=true]:data-[state=focus]:[&::-webkit-slider-thumb]:ring-error-fg aria-[invalid=true]:data-[state=focus]:[&::-moz-range-thumb]:ring-error-fg',
  'disabled:[&::-webkit-slider-thumb]:cursor-not-allowed disabled:[&::-webkit-slider-thumb]:border-neutral-300 disabled:[&::-webkit-slider-thumb]:bg-neutral-100 disabled:[&::-webkit-slider-thumb]:shadow-none',
  'disabled:[&::-webkit-slider-thumb:hover]:border-neutral-300',
  'disabled:[&::-moz-range-thumb]:cursor-not-allowed disabled:[&::-moz-range-thumb]:border-neutral-300 disabled:[&::-moz-range-thumb]:bg-neutral-100 disabled:[&::-moz-range-thumb]:shadow-none',
  'disabled:[&::-moz-range-thumb:hover]:border-neutral-300',
  'dark:disabled:[&::-webkit-slider-thumb]:border-neutral-600 dark:disabled:[&::-webkit-slider-thumb]:bg-neutral-800',
  'dark:disabled:[&::-webkit-slider-thumb:hover]:border-neutral-600',
  'dark:disabled:[&::-moz-range-thumb]:border-neutral-600 dark:disabled:[&::-moz-range-thumb]:bg-neutral-800',
  'dark:disabled:[&::-moz-range-thumb:hover]:border-neutral-600',
)

export type RangeValue = [number, number]

type RangeProps = {
  label: ReactNode
  min: number
  max: number
  value: RangeValue
  onChange: (value: RangeValue) => void
  step?: number
  hint?: ReactNode
  error?: ReactNode
  disabled?: boolean
  required?: boolean
  id?: string
  className?: string
  formatValue?: (value: number) => string
  'data-state'?: 'hover' | 'active' | 'focus'
}

const clamp = (amount: number, min: number, max: number) => Math.min(max, Math.max(min, amount))

const finiteOr = (amount: number, fallback: number) => (Number.isFinite(amount) ? amount : fallback)

export const Range = ({
  label,
  min,
  max,
  value,
  onChange,
  step = 1,
  hint,
  error,
  disabled = false,
  required = false,
  id,
  className,
  formatValue,
  'data-state': dataState,
}: RangeProps) => {
  const autoId = useId()
  const fieldId = id ?? autoId
  const labelId = useId()
  const minLabelId = useId()
  const maxLabelId = useId()
  const hintId = useId()
  const errorId = useId()
  const trackRef = useRef<HTMLDivElement>(null)
  const [trackWidth, setTrackWidth] = useState(0)
  const [activeThumb, setActiveThumb] = useState<'min' | 'max' | null>(null)

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const measure = () => setTrackWidth(track.getBoundingClientRect().width)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => observer.disconnect()
  }, [])

  const format = formatValue ?? ((amount: number) => amount.toLocaleString())
  const low = clamp(Math.min(finiteOr(value[0], min), finiteOr(value[1], max)), min, max)
  const high = clamp(Math.max(finiteOr(value[0], min), finiteOr(value[1], max)), min, max)
  const span = max - min || 1
  const start = (low - min) / span
  const end = (high - min) / span
  const crowded = (end - start) * Math.max(trackWidth - THUMB, 1) < THUMB
  const favorMin = (low + high) / 2 >= (min + max) / 2
  const description = describedBy(hint, hintId, error, errorId)
  const invalid = error ? true : undefined

  const zIndex = (thumb: 'min' | 'max') => {
    if (activeThumb === thumb) return 3
    if (!crowded) return 1
    if (favorMin) return thumb === 'min' ? 2 : 1
    return thumb === 'max' ? 2 : 1
  }

  const setLow = (next: number) => {
    if (Number.isNaN(next)) return
    onChange([clamp(Math.min(next, high), min, max), high])
  }

  const setHigh = (next: number) => {
    if (Number.isNaN(next)) return
    onChange([low, clamp(Math.max(next, low), min, max)])
  }

  return (
    <Field className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <span id={labelId} className="min-w-0 text-label text-fg">
          {label}
          {required ? <RequiredMark /> : null}
        </span>
        <span className={cx('shrink-0 text-body tabular-nums', disabled ? 'text-fg-muted' : 'text-fg')} aria-hidden="true">
          {format(low)} - {format(high)}
        </span>
      </div>
      <div
        ref={trackRef}
        role="group"
        aria-labelledby={labelId}
        aria-describedby={description}
        aria-invalid={invalid}
        className={cx('relative h-6', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}
        onPointerDown={(event) => {
          if (disabled || event.target instanceof HTMLInputElement) return
          const rect = trackRef.current?.getBoundingClientRect()
          if (!rect) return
          const ratio = clamp((event.clientX - rect.left - THUMB / 2) / Math.max(rect.width - THUMB, 1), 0, 1)
          const raw = min + ratio * span
          const next = clamp(min + Math.round((raw - min) / step) * step, min, max)
          if (Math.abs(next - low) <= Math.abs(next - high)) setLow(next)
          else setHigh(next)
        }}
      >
        <span id={minLabelId} className="sr-only">
          Minimum {label}
        </span>
        <span id={maxLabelId} className="sr-only">
          Maximum {label}
        </span>
        <div aria-hidden="true" className="absolute inset-x-3 top-1/2 h-1 -translate-y-1/2 rounded-full bg-neutral-200 dark:bg-neutral-700" />
        <div
          aria-hidden="true"
          className={cx(
            'absolute top-1/2 h-1 -translate-y-1/2 rounded-full',
            disabled ? 'bg-neutral-300 dark:bg-neutral-600' : 'bg-brand-solid',
          )}
          style={{
            left: `calc(0.75rem + (100% - 1.5rem) * ${start})`,
            right: `calc(0.75rem + (100% - 1.5rem) * ${1 - end})`,
          }}
        />
        <input
          id={`${fieldId}-min`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={low}
          disabled={disabled}
          data-state={dataState}
          aria-labelledby={minLabelId}
          aria-valuetext={format(low)}
          aria-invalid={invalid}
          aria-describedby={description}
          onPointerDown={() => setActiveThumb('min')}
          onFocus={() => setActiveThumb('min')}
          onChange={(event) => setLow(event.target.valueAsNumber)}
          style={{ zIndex: zIndex('min') }}
          className={sliderClass}
        />
        <input
          id={`${fieldId}-max`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={high}
          disabled={disabled}
          data-state={dataState}
          aria-labelledby={maxLabelId}
          aria-valuetext={format(high)}
          aria-invalid={invalid}
          aria-describedby={description}
          onPointerDown={() => setActiveThumb('max')}
          onFocus={() => setActiveThumb('max')}
          onChange={(event) => setHigh(event.target.valueAsNumber)}
          style={{ zIndex: zIndex('max') }}
          className={sliderClass}
        />
      </div>
      <div className="flex justify-between px-3 text-caption text-fg-muted tabular-nums" aria-hidden="true">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
      <FieldMessages hint={hint} error={error} hintId={hintId} errorId={errorId} />
    </Field>
  )
}
