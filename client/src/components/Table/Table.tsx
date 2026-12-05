import { useId, useState, type ReactNode } from 'react'

import { SortOrder } from '@server/shared/schema'
import { cx } from '@/utils/cx'
import { Button } from '@/components/Button'
import { Dialog, DialogBody, DialogClose, DialogDescription, DialogTitle } from '@/components/Dialog'
import { FilterIcon, Icon, SortIcon } from '@/components/Icon'
import { Range, type RangeValue } from '@/components/Range'
import { Select } from '@/components/Select'
import { TextField } from '@/components/TextField'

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
}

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

const ariaSortFor = (columnId: string, sort: TableSort | undefined): 'ascending' | 'descending' | 'none' => {
  if (sort?.columnId !== columnId) return 'none'
  return sort.order === 'asc' ? 'ascending' : 'descending'
}

export const Table = <Row,>({
  columns,
  rows,
  getRowKey,
  caption,
  empty = 'No results',
  sort,
  filters = [],
  onSort = () => { },
  onFilter = () => { }
}: TableProps<Row>) => {
  const captionId = useId()
  const sortId = useId()
  const [isFilterDialogOpen, setFilterDialogOpen] = useState(false)
  const filterColumns = columns.filter((column) => column.filter)
  const sortedColumn = columns.find((column) => column.id === sort?.columnId)
  const sortStatus = sort
    ? `Sorted by ${columnLabel(sortedColumn?.header ?? sort.columnId, sort.columnId)}, ${sort.order === 'asc' ? 'ascending' : 'descending'}`
    : ''

  return (
    <div className="@container w-full min-w-0 max-w-full rounded-lg bg-surface @3xl:p-8">
      <div className="flex flex-col sm:gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 id={captionId} className="m-0 py-3 text-center sm:text-left text-heading @3xl:px-4">
          {caption}
        </h1>
        <div className="flex w-full items-center gap-2 sm:w-auto sm:justify-end">
          {filterColumns.length > 0 ? (
            <>
              {/* Filter */}
              <Button
                variant="outline"
                className="h-9 min-w-0 flex-1 px-0! sm:size-9 sm:flex-none"
                aria-label="Filter"
                aria-pressed={filters.some((filter) => filter.value.trim() !== '')}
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
            {/* Sort */}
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
      <p className="sr-only" aria-live="polite">
        {sortStatus}
      </p>
      <table
        role="table"
        aria-labelledby={captionId}
        className="block w-full font-sans text-body text-fg @3xl:table @3xl:table-fixed @3xl:border-collapse"
      >
        <colgroup className="hidden @3xl:table-column-group">
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead role="rowgroup" className="block @3xl:table-header-group">
          <tr
            role="row"
            className="sr-only border-b border-border text-label text-fg-muted @3xl:not-sr-only @3xl:table-row"
          >
            {columns.map((column) => {
              const alignRight = column.align === 'right'
              return (
                <th
                  key={column.id}
                  role="columnheader"
                  scope="col"
                  aria-sort={column.sortable === false ? undefined : ariaSortFor(column.id, sort)}
                  className={cx('px-4 py-3', alignRight ? 'text-right tabular-nums' : column.align === 'center' ? 'text-center' : 'text-left')}
                >
                  <span className={column.align === 'center' ? 'text-center' : 'text-left'}>{column.header}</span>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block @3xl:table-row-group">
          {rows.length === 0 ? (
            <tr role="row" className="block @3xl:table-row">
              <td
                role="cell"
                colSpan={columns.length}
                aria-colspan={columns.length}
                aria-live="polite"
                className="block px-0 py-6 text-center text-fg-muted @3xl:table-cell @3xl:px-4"
              >
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={getRowKey(row)}
                role="row"
                className="block border-b border-border py-1 @3xl:table-row @3xl:py-0"
              >
                {columns.map((column) => (
                  <td
                    key={column.id}
                    role="cell"
                    className={cx(
                      'flex min-w-0 items-baseline justify-between gap-3 py-2',
                      '@3xl:table-cell @3xl:px-4 @3xl:py-3',
                      column.align === 'right'
                        ? '@3xl:text-right @3xl:tabular-nums'
                        : column.align === 'center'
                          ? '@3xl:text-center'
                          : '@3xl:text-left',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="min-w-0 text-label text-fg-muted wrap-break-word @3xl:hidden"
                    >
                      {column.header}
                    </span>
                    <span
                      className={cx(
                        'min-w-0 wrap-break-word',
                        column.align === 'right' ? 'text-right tabular-nums' : column.align === 'center' ? 'text-center' : 'text-left',
                      )}
                    >
                      {column.cell(row)}
                    </span>
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
