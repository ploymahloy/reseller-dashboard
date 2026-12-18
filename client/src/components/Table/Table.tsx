import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'

import { SortOrder } from 'shared/schema'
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

/** How a column appears when the table is in stacked (narrow) layout. */
export type ColumnStack =
  | 'field' // default label / value pair
  | 'title' // primary heading
  | 'aside' // sits beside the title (e.g. date)
  | 'badge' // compact id near the title
  | 'meta' // joined on a second line
  | 'detail' // third line; hidden when the cell is empty
  | 'action' // action cluster; omitted from the width threshold

export type Column<Row> = {
  id: string
  header: ReactNode
  cell: (row: Row) => ReactNode
  align?: 'left' | 'right' | 'center'
  width?: string
  filter?: ColumnFilter
  sortable?: boolean
  /** Stacked layout role. Defaults to `field`. */
  stack?: ColumnStack
  /** Optional stacked-only cell content (falls back to `cell`). */
  stackCell?: (row: Row) => ReactNode
  /**
   * When false, omit from the ResizeObserver width threshold that flips stacked → table.
   * Defaults to false for `stack: 'action'`, otherwise true.
   */
  countsTowardWidth?: boolean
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
  /** Sibling content beside the caption heading, such as a status badge. */
  captionAside?: ReactNode
  empty?: ReactNode
  sort?: TableSort
  filters?: TableFilter[]
  onSort?: (sort: TableSort) => void
  onFilter?: (filter: TableFilter) => void
  renderExpandedRow?: (row: Row) => ReactNode
  expandedRowKeys?: Array<string | number>
  onExpandedRowKeysChange?: (keys: Array<string | number>) => void
  /** Activate a row (click / Enter / Space). Ignored for interactive targets. */
  onRowActivate?: (row: Row) => void
  /** When false, omit the rounded surface shell (for nesting inside another workspace). */
  framed?: boolean
  className?: string
  /** Full-width content under the caption, such as date filters. */
  toolbar?: ReactNode
  /** Totals row. `label` fills the first column that has no value. */
  footer?: {
    label: ReactNode
    values: Partial<Record<string, ReactNode>>
  }
}

type TableLayout = 'stacked' | 'table'

const isInteractiveTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest('a, button, input, select, textarea, label, [role="button"]'))
}

const isEmptyNode = (node: ReactNode): boolean => {
  if (node == null || node === false || node === true) return true
  if (typeof node === 'string') return node.trim() === ''
  if (typeof node === 'number') return false
  if (Array.isArray(node)) return node.every(isEmptyNode)
  return false
}

const stackRole = <Row,>(column: Column<Row>): ColumnStack => column.stack ?? 'field'

const stackContent = <Row,>(column: Column<Row>, row: Row): ReactNode =>
  column.stackCell ? column.stackCell(row) : column.cell(row)

const columnCountsTowardWidth = <Row,>(column: Column<Row>): boolean => {
  if (column.countsTowardWidth !== undefined) return column.countsTowardWidth
  return stackRole(column) !== 'action'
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

const formatFilterDisplay = (column: Pick<Column<unknown>, 'filter'>, value: string): string => {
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

const requiredTableWidth = <Row,>(columns: Array<Column<Row>>): number =>
  columns
    .filter(columnCountsTowardWidth)
    .reduce((sum, column) => sum + parseColumnWidth(column.width), 0) + TABLE_PADDING_X

const chipClass = cx(
  'inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-canvas px-2 py-1 font-sans text-caption text-fg',
)

/** Apply on cells — `tr` backgrounds/cursors are unreliable in table layout. */
const rowHoverCellClass = cx(
  'cursor-pointer',
  'group-hover/row:bg-neutral-50 group-active/row:bg-neutral-100 dark:group-hover/row:bg-neutral-800 dark:group-active/row:bg-neutral-700',
)

const StackedCard = <Row,>({
  columns,
  row,
}: {
  columns: Array<Column<Row>>
  row: Row
}) => {
  const byRole = (role: ColumnStack) => columns.filter((column) => stackRole(column) === role)
  const titleColumns = byRole('title')
  const asideColumns = byRole('aside')
  const badgeColumns = byRole('badge')
  const metaColumns = byRole('meta')
  const detailColumns = byRole('detail')
  const actionColumns = byRole('action')
  const fieldColumns = byRole('field')

  const metaParts = metaColumns
    .map((column) => ({ column, content: stackContent(column, row) }))
    .filter((entry) => !isEmptyNode(entry.content))
  const detailParts = detailColumns
    .map((column) => ({ column, content: stackContent(column, row) }))
    .filter((entry) => !isEmptyNode(entry.content))
  const actionParts = actionColumns
    .map((column) => ({ column, content: stackContent(column, row) }))
    .filter((entry) => !isEmptyNode(entry.content))

  return (
    <div className="grid gap-1.5 px-1 py-2 group-data-[layout=table]:hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {badgeColumns.map((column) => (
              <span key={column.id} className="shrink-0 font-mono text-caption text-fg-muted">
                #{stackContent(column, row)}
              </span>
            ))}
            {titleColumns.map((column) => (
              <span key={column.id} className="min-w-0 text-body font-medium text-fg wrap-break-word">
                {stackContent(column, row)}
              </span>
            ))}
            {asideColumns.map((column) => (
              <span key={column.id} className="shrink-0 text-caption text-fg-muted">
                {stackContent(column, row)}
              </span>
            ))}
          </div>
        </div>
        {actionParts.length > 0 ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {actionParts.map(({ column, content }) => (
              <span key={column.id} className="inline-flex items-center">
                {content}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {metaParts.length > 0 ? (
        <p className="m-0 text-body-sm text-fg tabular-nums">
          {metaParts.map((entry, index) => (
            <Fragment key={entry.column.id}>
              {index > 0 ? <span className="text-fg-muted"> · </span> : null}
              <span>{entry.content}</span>
            </Fragment>
          ))}
        </p>
      ) : null}
      {detailParts.map(({ column, content }) => (
        <p key={column.id} className="m-0 truncate text-caption text-fg-muted">
          {content}
        </p>
      ))}
      {fieldColumns.map((column) => {
        const content = stackContent(column, row)
        if (isEmptyNode(content)) return null
        return (
          <div key={column.id} className="flex min-w-0 items-baseline justify-between gap-3">
            <span className="min-w-0 text-label text-fg-muted wrap-break-word">{column.header}</span>
            <span
              className={cx(
                'min-w-0 wrap-break-word',
                column.align === 'right' ? 'text-right tabular-nums' : column.align === 'center' ? 'text-center' : 'text-left',
              )}
            >
              {content}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export const Table = <Row,>({
  columns,
  rows,
  getRowKey,
  caption,
  captionAside,
  empty = 'No results',
  sort,
  filters = [],
  onSort = () => { },
  onFilter = () => { },
  renderExpandedRow,
  expandedRowKeys,
  onExpandedRowKeysChange,
  onRowActivate,
  framed = true,
  className,
  toolbar,
  footer,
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
  const cardStack = columns.some((column) => {
    const role = stackRole(column)
    return role === 'title' || role === 'aside' || role === 'badge' || role === 'meta' || role === 'detail'
  })
  const requiredWidth = requiredTableWidth(columns)
  const currentExpandedKeys = expandedRowKeys ?? uncontrolledExpandedKeys
  const rowActivatable = expandable || onRowActivate !== undefined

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

  const activateRow = (row: Row, key: string | number) => {
    if (expandable) toggleExpanded(key)
    onRowActivate?.(row)
  }

  const handleRowClick = (row: Row, key: string | number, event: MouseEvent<HTMLTableRowElement>) => {
    if (!rowActivatable) return
    if (isInteractiveTarget(event.target)) return
    activateRow(row, key)
  }

  const handleRowKeyDown = (row: Row, key: string | number, event: KeyboardEvent<HTMLTableRowElement>) => {
    if (!rowActivatable) return
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    activateRow(row, key)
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
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1
            id={captionId}
            className="m-0 min-w-0 py-2 text-left text-heading group-data-[layout=table]:px-3"
          >
            {caption}
          </h1>
          {captionAside}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {filterColumns.length > 0 ? (
            <>
              <Button
                variant="outline"
                className="size-9 px-0!"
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
          <div className="relative size-9">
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
                'pointer-events-none size-9 px-0!',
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
      {toolbar ? <div className="mb-3 min-w-0 group-data-[layout=table]:px-3">{toolbar}</div> : null}
      {showViewStrip ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 group-data-[layout=table]:px-3" aria-label="Active view">
          {activeFilters.map((filter) => {
            const column = columns.find((entry) => entry.id === filter.columnId)
            const label = columnLabel(column?.header ?? filter.columnId, filter.columnId)
            const display = column
              ? formatFilterDisplay(column, filter.value)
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
                    tabIndex={rowActivatable ? 0 : undefined}
                    aria-expanded={expandable ? expanded : undefined}
                    aria-controls={expandable && expanded ? expandedContentId : undefined}
                    onClick={rowActivatable ? (event) => handleRowClick(row, rowKey, event) : undefined}
                    onKeyDown={rowActivatable ? (event) => handleRowKeyDown(row, rowKey, event) : undefined}
                    className={cx(
                      'group/row block border-b border-border py-1 group-data-[layout=table]:table-row group-data-[layout=table]:py-0',
                      rowActivatable && cx('cursor-pointer', focusRing),
                    )}
                  >
                    {cardStack ? (
                      <>
                        <td
                          role="cell"
                          colSpan={columns.length}
                          aria-colspan={columns.length}
                          className={cx(
                            'block min-w-0 group-data-[layout=table]:hidden',
                            rowActivatable && rowHoverCellClass,
                          )}
                        >
                          <StackedCard columns={columns} row={row} />
                        </td>
                        {columns.map((column) => (
                          <td
                            key={column.id}
                            role="cell"
                            className={cx(
                              'hidden min-w-0 group-data-[layout=table]:table-cell group-data-[layout=table]:px-3 group-data-[layout=table]:py-3',
                              rowActivatable && rowHoverCellClass,
                              column.align === 'right'
                                ? 'group-data-[layout=table]:text-right group-data-[layout=table]:tabular-nums'
                                : column.align === 'center'
                                  ? 'group-data-[layout=table]:text-center'
                                  : 'group-data-[layout=table]:text-left',
                            )}
                          >
                            <span className="min-w-0 wrap-break-word">{column.cell(row)}</span>
                          </td>
                        ))}
                      </>
                    ) : (
                      columns.map((column, columnIndex) => (
                        <td
                          key={column.id}
                          role="cell"
                          className={cx(
                            'flex min-w-0 items-baseline justify-between gap-3 py-2',
                            'group-data-[layout=table]:table-cell group-data-[layout=table]:px-3 group-data-[layout=table]:py-3',
                            rowActivatable && rowHoverCellClass,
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
                      ))
                    )}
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
        {footer ? (
          <tfoot role="rowgroup" className="block border-t-2 border-border-strong bg-canvas group-data-[layout=table]:table-footer-group">
            <tr role="row" className="block bg-canvas group-data-[layout=table]:table-row">
              <td
                role="cell"
                colSpan={columns.length}
                aria-colspan={columns.length}
                className="block bg-canvas px-1 py-3 group-data-[layout=table]:hidden"
              >
                <div className="grid gap-1.5">
                  <div className="min-w-0 font-medium wrap-break-word">{footer.label}</div>
                  {columns.map((column) => {
                    const content = footer.values[column.id]
                    if (content == null || content === false) return null
                    return (
                      <div key={column.id} className="flex min-w-0 items-baseline justify-between gap-3">
                        <span className="min-w-0 text-label text-fg-muted wrap-break-word">{column.header}</span>
                        <span className={cx('min-w-0 wrap-break-word', column.align === 'right' ? 'text-right font-medium tabular-nums' : 'font-medium')}>
                          {content}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </td>
              {columns.map((column, index) => {
                const content = footer.values[column.id]
                const labelIndex = columns.findIndex((entry) => footer.values[entry.id] == null)
                const showLabel = content == null && index === labelIndex
                return (
                  <td
                    key={column.id}
                    role="cell"
                    className={cx(
                      'hidden min-w-0 bg-canvas px-3 py-3 font-medium group-data-[layout=table]:table-cell',
                      column.align === 'right' ? 'text-right tabular-nums' : column.align === 'center' ? 'text-center' : 'text-left',
                    )}
                  >
                    <span className="min-w-0 wrap-break-word">{content ?? (showLabel ? footer.label : null)}</span>
                  </td>
                )
              })}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  )
}
