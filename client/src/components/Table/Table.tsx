import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'

import { SortOrder } from '@server/shared/schema'
import { cx } from '@/utils/cx'
import { Button } from '@/components/Button'
import { Dialog, DialogBody, DialogClose, DialogDescription, DialogTitle } from '@/components/Dialog'
import { CloseIcon, FilterIcon, Icon, SortIcon } from '@/components/Icon'
import { Range, type RangeValue } from '@/components/Range'
import { Select } from '@/components/Select'
import { TextField } from '@/components/TextField'
import { focusRing } from '@/components/styles'

export type ColumnFilter =
  | { type: 'range'; min: number; max: number; step?: number }
  | { type: 'select'; options: ReadonlyArray<{ value: string; label: string }> }
  | { type: 'text' }

export type Column<Row> = {
  id: string
  header: ReactNode
  cell: (row: Row) => ReactNode
  align?: 'left' | 'right' | 'center'
  width?: string
  filter?: ColumnFilter
  sortable?: boolean
}

export type TableSort = {
  columnId: string
  order: SortOrder
}

export type TableFilter = {
  columnId: string
  value: string
}

export type TableProps<Row> = {
  columns: Array<Column<Row>>
  rows: Row[]
  getRowKey: (row: Row) => string | number
  caption: ReactNode
  empty?: ReactNode
  sort?: TableSort
  filters?: TableFilter[]
  onSort?: (sort: TableSort) => void
  onFilter?: (filter: TableFilter) => void
  renderExpandedRow?: (row: Row) => ReactNode
  expandedRowKeys?: Array<string | number>
  onExpandedRowKeysChange?: (keys: Array<string | number>) => void
  /** When false, omit the rounded surface shell (for nesting inside another workspace). */
  framed?: boolean
  className?: string
}

type TableLayout = 'stacked' | 'table'

const isInteractiveTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest('a, button, input, select, textarea, label, [role="button"]'))
}

const DEFAULT_COLUMN_WIDTH = 120
/** Horizontal padding on the table shell (`p-3` → 0.75rem each side). */
const TABLE_PADDING_X = 24

const sortOptionValue = (columnId: string, order: SortOrder): string => `${columnId}:${order}`

const sortFromOption = (value: string): TableSort | undefined => {
  const splitAt = value.lastIndexOf(':')
  if (splitAt <= 0) return undefined
  const columnId = value.slice(0, splitAt)
  const order = SortOrder.safeParse(value.slice(splitAt + 1))
  if (!order.success) return undefined
  return { columnId, order: order.data }
}

const columnLabel = (header: ReactNode, id: string): string => (typeof header === 'string' ? header : id)

const filterValue = (filters: TableFilter[], columnId: string): string =>
  filters.find((filter) => filter.columnId === columnId)?.value ?? ''

const rangeValue = (value: string, min: number, max: number): RangeValue => {
  const [rawLow, rawHigh] = value.split(',')
  const low = Number(rawLow)
  const high = Number(rawHigh)
  return [Number.isFinite(low) ? low : min, Number.isFinite(high) ? high : max]
}

const formatFilterDisplay = (column: Column<unknown>, value: string): string => {
  const filter = column.filter
  if (!filter) return value
  if (filter.type === 'range') {
    const [low, high] = value.split(',')
    return `${low ?? ''}–${high ?? ''}`
  }
  if (filter.type === 'select') {
    return filter.options.find((option) => option.value === value)?.label ?? value
  }
  return value
}

const ariaSortFor = (columnId: string, sort: TableSort | undefined): 'ascending' | 'descending' | 'none' => {
  if (sort?.columnId !== columnId) return 'none'
  return sort.order === 'asc' ? 'ascending' : 'descending'
}

const parseColumnWidth = (width: string | undefined): number => {
  if (!width) return DEFAULT_COLUMN_WIDTH
  const parsed = Number.parseFloat(width)
  return Number.isFinite(parsed) ? parsed : DEFAULT_COLUMN_WIDTH
}

const requiredTableWidth = (columns: Array<{ width?: string }>): number =>
  columns.reduce((sum, column) => sum + parseColumnWidth(column.width), 0) + TABLE_PADDING_X

const chipClass = cx(
  'inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-canvas px-2 py-1 font-sans text-caption text-fg',
)

export const Table = <Row,>({
  columns,
  rows,
  getRowKey,
  caption,
  empty = 'No results',
  sort,
  filters = [],
  onSort = () => { },
  onFilter = () => { },
  renderExpandedRow,
  expandedRowKeys,
  onExpandedRowKeysChange,
  framed = true,
  className,
}: TableProps<Row>) => {
  const captionId = useId()
  const sortId = useId()
  const expandBaseId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<TableLayout>('stacked')
  const [isFilterDialogOpen, setFilterDialogOpen] = useState(false)
  const [uncontrolledExpandedKeys, setUncontrolledExpandedKeys] = useState<Array<string | number>>([])
  const filterColumns = columns.filter((column) => column.filter)
  const sortedColumn = columns.find((column) => column.id === sort?.columnId)
  const sortLabel = sort
    ? columnLabel(sortedColumn?.header ?? sort.columnId, sort.columnId)
    : ''
  const sortStatus = sort
    ? `Sorted by ${sortLabel}, ${sort.order === 'asc' ? 'ascending' : 'descending'}`
    : ''
  const activeFilters = filters.filter((filter) => filter.value.trim() !== '')
  const showViewStrip = activeFilters.length > 0 || sort !== undefined
  const expandable = renderExpandedRow !== undefined
  const requiredWidth = requiredTableWidth(columns)
  const currentExpandedKeys = expandedRowKeys ?? uncontrolledExpandedKeys

  const setExpandedKeys = (keys: Array<string | number>) => {
    if (expandedRowKeys === undefined) setUncontrolledExpandedKeys(keys)
    onExpandedRowKeysChange?.(keys)
  }

  const toggleExpanded = (key: string | number) => {
    setExpandedKeys(
      currentExpandedKeys.includes(key)
        ? currentExpandedKeys.filter((entry) => entry !== key)
        : [...currentExpandedKeys, key],
    )
  }

  const handleExpandableRowClick = (key: string | number, event: MouseEvent<HTMLTableRowElement>) => {
    if (isInteractiveTarget(event.target)) return
    toggleExpanded(key)
  }

  const handleExpandableRowKeyDown = (key: string | number, event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    toggleExpanded(key)
  }

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const measure = () => {
      setLayout(root.clientWidth >= requiredWidth ? 'table' : 'stacked')
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [requiredWidth])

  return (
    <div
      ref={rootRef}
      data-layout={layout}
      className={cx(
        'group @container w-full min-w-0 max-w-full overflow-x-hidden',
        framed && 'rounded-lg bg-surface p-3',
        className,
      )}
    >
      <div className="flex flex-col sm:gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1
          id={captionId}
          className="m-0 py-3 text-center text-heading sm:text-left group-data-[layout=table]:px-3"
        >
          {caption}
        </h1>
        <div className="flex w-full items-center gap-2 sm:w-auto sm:justify-end">
          {filterColumns.length > 0 ? (
            <>
              <Button
                variant="outline"
                className="h-9 min-w-0 flex-1 px-0! sm:size-9 sm:flex-none"
                aria-label="Filter"
                aria-pressed={activeFilters.length > 0}
                onClick={() => setFilterDialogOpen(true)}
              >
                <Icon className="size-6 md:size-7">
                  <FilterIcon />
                </Icon>
              </Button>
              <Dialog open={isFilterDialogOpen} onClose={() => setFilterDialogOpen(false)}>
                <div className="flex items-start gap-3 p-4">
                  <div className="grid min-w-0 flex-1 gap-1">
                    <DialogTitle>Filter</DialogTitle>
                    <DialogDescription>Show rows that match these fields.</DialogDescription>
                  </div>
                  <DialogClose />
                </div>
                <DialogBody className="grid gap-4">
                  {filterColumns.map((column) => {
                    const filter = column.filter
                    if (!filter) return null
                    const label = columnLabel(column.header, column.id)
                    const value = filterValue(filters, column.id)
                    if (filter.type === 'text') {
                      return (
                        <TextField
                          key={column.id}
                          label={label}
                          value={value}
                          onChange={(event) => onFilter({ columnId: column.id, value: event.target.value })}
                        />
                      )
                    }
                    if (filter.type === 'range') {
                      return (
                        <Range
                          key={column.id}
                          label={label}
                          min={filter.min}
                          max={filter.max}
                          step={filter.step}
                          value={rangeValue(value, filter.min, filter.max)}
                          onChange={([low, high]) => onFilter({ columnId: column.id, value: `${low},${high}` })}
                        />
                      )
                    }
                    if (filter.type === 'select') {
                      return (
                        <Select
                          key={column.id}
                          label={label}
                          value={value}
                          onChange={(event) => onFilter({ columnId: column.id, value: event.target.value })}
                        >
                          <option value="">{`Any ${label.toLowerCase()}`}</option>
                          {filter.options.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      )
                    }
                  })}
                </DialogBody>
              </Dialog>
            </>
          ) : (
            null
          )}
          <div className="relative h-9 min-w-0 flex-1 sm:size-9 sm:flex-none">
            <select
              id={sortId}
              aria-label="Sort"
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 outline-none"
              value={sort ? sortOptionValue(sort.columnId, sort.order) : ''}
              onChange={(event) => {
                const next = sortFromOption(event.target.value)
                if (next) onSort(next)
              }}
            >
              <option value="" disabled>
                Sort
              </option>
              {columns.filter((column) => column.sortable !== false).flatMap((column) => {
                const label = columnLabel(column.header, column.id)
                return SortOrder.options.map((order) => (
                  <option key={sortOptionValue(column.id, order)} value={sortOptionValue(column.id, order)}>
                    {`${label} ${order === 'asc' ? 'ascending' : 'descending'}`}
                  </option>
                ))
              })}
            </select>
            <Button
              variant="outline"
              tabIndex={-1}
              aria-hidden
              className={cx(
                'pointer-events-none h-9 w-full px-0! sm:size-9',
                'peer-hover:bg-neutral-100 peer-active:bg-neutral-200',
                'dark:peer-hover:bg-neutral-800 dark:peer-active:bg-neutral-700',
                'peer-focus-visible:border-focus peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas',
              )}
            >
              <Icon className="size-6 md:size-7">
                <SortIcon />
              </Icon>
            </Button>
          </div>
        </div>
      </div>
      {showViewStrip ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 group-data-[layout=table]:px-3" aria-label="Active view">
          {activeFilters.map((filter) => {
            const column = columns.find((entry) => entry.id === filter.columnId)
            const label = columnLabel(column?.header ?? filter.columnId, filter.columnId)
            const display = column
              ? formatFilterDisplay(column as Column<unknown>, filter.value)
              : filter.value
            return (
              <span key={filter.columnId} className={chipClass}>
                <span className="min-w-0 truncate">
                  <span className="text-fg-muted">{label}: </span>
                  {display}
                </span>
                <button
                  type="button"
                  className={cx('inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-neutral-100 hover:text-fg dark:hover:bg-neutral-800', focusRing)}
                  aria-label={`Clear ${label} filter`}
                  onClick={() => onFilter({ columnId: filter.columnId, value: '' })}
                >
                  <Icon size="sm">
                    <CloseIcon />
                  </Icon>
                </button>
              </span>
            )
          })}
          {sort ? (
            <span className={chipClass}>
              <span className="min-w-0 truncate">
                Sorted by {sortLabel} {sort.order === 'asc' ? 'ascending' : 'descending'}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {sortStatus}
      </p>
      <table
        role="table"
        aria-labelledby={captionId}
        className="block w-full font-sans text-body text-fg group-data-[layout=table]:table group-data-[layout=table]:table-fixed group-data-[layout=table]:border-collapse"
      >
        <colgroup className="hidden group-data-[layout=table]:table-column-group">
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead role="rowgroup" className="block group-data-[layout=table]:table-header-group">
          <tr
            role="row"
            className="sr-only border-b border-border text-label text-fg-muted group-data-[layout=table]:not-sr-only group-data-[layout=table]:table-row"
          >
            {columns.map((column) => {
              const alignRight = column.align === 'right'
              return (
                <th
                  key={column.id}
                  role="columnheader"
                  scope="col"
                  aria-sort={column.sortable === false ? undefined : ariaSortFor(column.id, sort)}
                  className={cx('px-3 py-3', alignRight ? 'text-right tabular-nums' : column.align === 'center' ? 'text-center' : 'text-left')}
                >
                  <span className={column.align === 'center' ? 'text-center' : 'text-left'}>{column.header}</span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block group-data-[layout=table]:table-row-group">
          {rows.length === 0 ? (
            <tr role="row" className="block group-data-[layout=table]:table-row">
              <td
                role="cell"
                colSpan={columns.length}
                aria-colspan={columns.length}
                aria-live="polite"
                className="block px-0 py-6 text-center text-fg-muted group-data-[layout=table]:table-cell group-data-[layout=table]:px-3"
              >
                <span className="mx-auto flex h-lh w-fit max-w-full items-center justify-center">{empty}</span>
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const rowKey = getRowKey(row)
              const expanded = expandable && currentExpandedKeys.includes(rowKey)
              const expandedContentId = `${expandBaseId}-expanded-${rowKey}`

              return (
                <Fragment key={rowKey}>
                  <tr
                    role="row"
                    tabIndex={expandable ? 0 : undefined}
                    aria-expanded={expandable ? expanded : undefined}
                    aria-controls={expandable && expanded ? expandedContentId : undefined}
                    onClick={expandable ? (event) => handleExpandableRowClick(rowKey, event) : undefined}
                    onKeyDown={expandable ? (event) => handleExpandableRowKeyDown(rowKey, event) : undefined}
                    className={cx(
                      'block border-b border-border py-1 group-data-[layout=table]:table-row group-data-[layout=table]:py-0',
                      expandable &&
                      cx(
                        'cursor-pointer hover:bg-neutral-50 active:bg-neutral-100 dark:hover:bg-neutral-900 dark:active:bg-neutral-800',
                        focusRing,
                      ),
                    )}
                  >
                    {columns.map((column, columnIndex) => (
                      <td
                        key={column.id}
                        role="cell"
                        className={cx(
                          'flex min-w-0 items-baseline justify-between gap-3 py-2',
                          'group-data-[layout=table]:table-cell group-data-[layout=table]:px-3 group-data-[layout=table]:py-3',
                          column.align === 'right'
                            ? 'group-data-[layout=table]:text-right group-data-[layout=table]:tabular-nums'
                            : column.align === 'center'
                              ? 'group-data-[layout=table]:text-center'
                              : 'group-data-[layout=table]:text-left',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="min-w-0 text-label text-fg-muted wrap-break-word group-data-[layout=table]:hidden"
                        >
                          {column.header}
                        </span>
                        <span
                          className={cx(
                            'min-w-0 wrap-break-word',
                            expandable && columnIndex === 0 && 'inline-flex items-center gap-2',
                            column.align === 'right' ? 'text-right tabular-nums' : column.align === 'center' ? 'text-center' : 'text-left',
                          )}
                        >
                          {column.cell(row)}
                        </span>
                      </td>
                    ))}
                  </tr>
                  {expanded ? (
                    <tr
                      role="row"
                      className="block border-b border-border bg-neutral-50 group-data-[layout=table]:table-row dark:bg-neutral-900"
                    >
                      <td
                        id={expandedContentId}
                        role="cell"
                        colSpan={columns.length}
                        aria-colspan={columns.length}
                        className="block min-w-0 max-w-full overflow-hidden px-0 py-3 group-data-[layout=table]:table-cell group-data-[layout=table]:px-3"
                      >
                        {renderExpandedRow(row)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
