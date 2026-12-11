import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { ThemePanels } from '@/tokens/ThemePanels'
import { Table, type Column, type TableFilter, type TableProps, type TableSort } from './Table'

type SampleRow = {
  id: string
  name: string
  sku: string
  cost: number
}

const sampleRows: SampleRow[] = [
  { id: 'cam-104', name: 'Polaroid camera', sku: 'CAM-104', cost: 42 },
  { id: 'app-220', name: 'Wool coat', sku: 'APP-220', cost: 85 },
  { id: 'hom-018', name: 'Desk lamp', sku: 'HOM-018', cost: 16 },
]

const formatCost = (cost: number) => `$${cost.toFixed(2)}`

const columns: Array<Column<SampleRow>> = [
  { id: 'name', header: 'Name', filter: { type: 'text' }, cell: (row) => row.name },
  { id: 'sku', header: 'SKU', filter: { type: 'text' }, cell: (row) => row.sku },
  {
    id: 'cost',
    header: 'Cost',
    align: 'right',
    filter: { type: 'range', min: 0, max: 100, step: 1 },
    cell: (row) => formatCost(row.cost),
  },
]

const byCost = (order: TableSort['order']) => (left: SampleRow, right: SampleRow) => {
  return order === 'asc' ? left.cost - right.cost : right.cost - left.cost
}

const CatalogTable = (props: TableProps<SampleRow>) => <Table {...props} />

const meta = {
  title: 'Components/Table',
  component: CatalogTable,
  parameters: { layout: 'fullscreen' },
  args: {
    caption: 'Catalog',
    columns,
    rows: sampleRows,
    getRowKey: (row: SampleRow) => row.id,
    empty: 'No results',
  },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6 font-sans text-fg">
        <ThemePanels>
          <Story />
        </ThemePanels>
      </div>
    ),
  ],
} satisfies Meta<typeof CatalogTable>

export default meta
type Story = StoryObj<typeof meta>

const PopulatedTable = () => {
  const [sort, setSort] = useState<TableSort | undefined>(undefined)
  const rows = sort?.columnId === 'cost' ? [...sampleRows].sort(byCost(sort.order)) : sampleRows

  return (
    <CatalogTable
      caption="Catalog"
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.id}
      sort={sort}
      onSort={setSort}
    />
  )
}

export const Populated: Story = {
  render: () => <PopulatedTable />,
}

export const Empty: Story = {
  args: {
    rows: [],
    empty: 'No results',
  },
}

export const Sorted: Story = {
  args: {
    rows: [...sampleRows].sort(byCost('desc')),
    sort: { columnId: 'cost', order: 'desc' },
    onSort: () => {},
  },
}

const FilteredAndSortedTable = () => {
  const [sort, setSort] = useState<TableSort | undefined>({ columnId: 'cost', order: 'desc' })
  const [filters, setFilters] = useState<TableFilter[]>([
    { columnId: 'name', value: 'camera' },
    { columnId: 'cost', value: '10,90' },
  ])
  const rows = sort?.columnId === 'cost' ? [...sampleRows].sort(byCost(sort.order)) : sampleRows

  return (
    <CatalogTable
      caption="Catalog"
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.id}
      sort={sort}
      filters={filters}
      onSort={setSort}
      onFilter={(next) => {
        setFilters((current) => {
          const rest = current.filter((entry) => entry.columnId !== next.columnId)
          if (next.value.trim() === '') return rest
          return [...rest, next]
        })
      }}
    />
  )
}

export const FilteredAndSorted: Story = {
  render: () => <FilteredAndSortedTable />,
}

const ExpandableTable = () => {
  const [expandedRowKeys, setExpandedRowKeys] = useState<Array<string | number>>(['cam-104'])

  return (
    <CatalogTable
      caption="Catalog"
      columns={columns}
      rows={sampleRows}
      getRowKey={(row) => row.id}
      expandedRowKeys={expandedRowKeys}
      onExpandedRowKeysChange={setExpandedRowKeys}
      renderExpandedRow={(row) => (
        <div className="rounded-md border border-border bg-canvas px-4 py-3 text-body-sm text-fg-muted">
          Nested details for {row.name} ({row.sku}).
        </div>
      )}
    />
  )
}

export const Expandable: Story = {
  render: () => <ExpandableTable />,
}
