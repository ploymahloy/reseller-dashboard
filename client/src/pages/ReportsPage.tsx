import { type JSX, useEffect, useMemo, useState } from "react";

import { request } from "@/api/request";
import {
  Button,
  Pagination,
  SpinnerIcon,
  Tab,
  Table,
  TabList,
  TabPanel,
  Tabs,
  TextField,
  ItemStatusBadge,
  type Column,
  type TableSort,
} from "@/components";
import { type ItemStatus } from "@server/item/item.schema";
import { type ProfitReport } from "@server/report/report.schema";
import { formatCost, formatNumericDate } from "@server/shared/utils";

type ReportTab = "items" | "acquisitions" | "suppliers";

const moneyCell = (value: number | null) => (value === null ? "—" : formatCost(value));

const profitTone = (value: number) =>
  value > 0 ? "text-success-fg" : value < 0 ? "text-error-fg" : undefined;

const profitCell = (value: number | null) =>
  value === null ? "—" : <span className={profitTone(value)}>{formatCost(value)}</span>;

const sortValue = (value: unknown): number | string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return String(value);
};

const sortRows = <Row extends object>(rows: readonly Row[], sort: TableSort | undefined): Row[] => {
  if (sort === undefined) return [...rows];
  const direction = sort.order === "asc" ? 1 : -1;
  const columnId = sort.columnId as keyof Row;
  return [...rows].sort((left, right) => {
    const a = sortValue(left[columnId]);
    const b = sortValue(right[columnId]);
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    if (typeof a === "number" && typeof b === "number") return (a - b) * direction;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) * direction;
  });
};

const itemColumns: Array<Column<ProfitReport["items"][number]>> = [
  { id: "name", header: "Name", stack: "title", cell: (row) => row.name },
  { id: "supplier_name", header: "Supplier", cell: (row) => row.supplier_name },
  { id: "acquisition_id", header: "Acquisition", width: "120px", cell: (row) => row.acquisition_id },
  {
    id: "status",
    header: "Status",
    width: "140px",
    cell: (row) => <ItemStatusBadge status={row.status as ItemStatus} />,
  },
  { id: "allocated_cost", header: "Cost", align: "right", width: "110px", cell: (row) => formatCost(row.allocated_cost) },
  { id: "sold_price", header: "Sold price", align: "right", width: "120px", cell: (row) => moneyCell(row.sold_price) },
  { id: "profit", header: "Profit", align: "right", width: "110px", cell: (row) => profitCell(row.profit) },
  {
    id: "sold_at",
    header: "Sold",
    width: "160px",
    cell: (row) => (row.sold_at === null ? "—" : formatNumericDate(row.sold_at)),
  },
];

const acquisitionColumns: Array<Column<ProfitReport["acquisitions"][number]>> = [
  { id: "id", header: "ID", width: "80px", stack: "badge", cell: (row) => row.id },
  { id: "supplier_name", header: "Supplier", stack: "title", cell: (row) => row.supplier_name },
  { id: "purchase_date", header: "Purchased", width: "160px", cell: (row) => formatNumericDate(row.purchase_date) },
  { id: "landed_cost", header: "Landed cost", align: "right", cell: (row) => formatCost(row.landed_cost) },
  { id: "revenue", header: "Revenue", align: "right", cell: (row) => formatCost(row.revenue) },
  { id: "profit", header: "Profit", align: "right", cell: (row) => profitCell(row.profit) },
  { id: "remaining_cost", header: "Remaining cost", align: "right", cell: (row) => formatCost(row.remaining_cost) },
];

const supplierColumns: Array<Column<ProfitReport["suppliers"][number]>> = [
  { id: "supplier_name", header: "Supplier", stack: "title", cell: (row) => row.supplier_name },
  { id: "acquisition_count", header: "Lots", width: "80px", cell: (row) => row.acquisition_count },
  { id: "spend", header: "Spend", align: "right", cell: (row) => formatCost(row.spend) },
  { id: "revenue", header: "Revenue", align: "right", cell: (row) => formatCost(row.revenue) },
  { id: "profit", header: "Profit", align: "right", cell: (row) => profitCell(row.profit) },
  { id: "remaining_cost", header: "Remaining cost", align: "right", cell: (row) => formatCost(row.remaining_cost) },
];

const SummaryCard = ({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) => (
  <div className="rounded-lg border border-border bg-surface p-3">
    <p className="m-0 text-caption text-fg-muted">{label}</p>
    <p className={`m-0 mt-1 text-title tabular-nums text-fg ${valueClass ?? ""}`}>{value}</p>
  </div>
);

export const ReportsPage = (): JSX.Element => {
  const [soldFrom, setSoldFrom] = useState("");
  const [soldTo, setSoldTo] = useState("");
  const [tab, setTab] = useState<ReportTab>("items");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [itemSort, setItemSort] = useState<TableSort>();
  const [acquisitionSort, setAcquisitionSort] = useState<TableSort>();
  const [supplierSort, setSupplierSort] = useState<TableSort>();
  const [report, setReport] = useState<ProfitReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (soldFrom !== "") params.set("sold_from", soldFrom);
    if (soldTo !== "") params.set("sold_to", soldTo);
    const text = params.toString();
    return text === "" ? "" : `?${text}`;
  }, [soldFrom, soldTo]);

  const load = async () => {
    setIsLoading(true);
    const result = await request<ProfitReport>(`/reports/profit${query}`);
    setIsLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setReport(result.data);
  };

  useEffect(() => {
    void load();
  }, [query]);

  const saveSoldPrice = async (itemId: number) => {
    if (!/^\d+(\.\d{0,2})?$/.test(editPrice)) {
      setSaveError("Enter a sold price of zero or more.");
      return;
    }
    const result = await request(`/items/${itemId}`, {
      method: "PATCH",
      body: { sold_price: Number(editPrice) },
    });
    if (!result.ok) {
      setSaveError("Could not update the sold price.");
      return;
    }
    setEditingId(null);
    setSaveError(null);
    await load();
  };

  const sortedItems = useMemo(() => sortRows(report?.items ?? [], itemSort), [itemSort, report?.items]);
  const itemRows = sortedItems.slice((page - 1) * pageSize, page * pageSize);
  const acquisitionRows = useMemo(
    () => sortRows(report?.acquisitions ?? [], acquisitionSort),
    [acquisitionSort, report?.acquisitions],
  );
  const supplierRows = useMemo(
    () => sortRows(report?.suppliers ?? [], supplierSort),
    [report?.suppliers, supplierSort],
  );

  const columns = itemColumns.map((column) =>
    column.id !== "sold_price"
      ? column
      : {
        ...column,
        cell: (row: ProfitReport["items"][number]) =>
          editingId === row.id ? (
            <div className="grid gap-1">
              <TextField
                label={`Sold price for ${row.name}`}
                value={editPrice}
                onChange={(event) => setEditPrice(event.target.value)}
              />
              <div className="flex gap-1">
                <Button onClick={() => void saveSoldPrice(row.id)}>Save</Button>
                <Button variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
              </div>
              {saveError && <p role="alert" className="m-0 text-caption text-error-fg">{saveError}</p>}
            </div>
          ) : (
            <button
              type="button"
              className="cursor-pointer bg-transparent p-0 text-right tabular-nums text-fg"
              onClick={() => {
                setEditingId(row.id);
                setEditPrice(row.sold_price === null ? "" : row.sold_price.toFixed(2));
                setSaveError(null);
              }}
            >
              {moneyCell(row.sold_price)}
            </button>
          ),
      },
  );

  const empty = isLoading ? (
    <SpinnerIcon />
  ) : error ? (
    <span>An error occurred while loading the profit report. Please refresh the page.</span>
  ) : (
    <span>No sales or scrap losses in this range yet.</span>
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg bg-surface p-3">
        <div className="w-44">
          <TextField label="Sold from" type="date" value={soldFrom} onChange={(event) => { setSoldFrom(event.target.value); setPage(1); }} />
        </div>
        <div className="w-44">
          <TextField label="Sold to" type="date" value={soldTo} onChange={(event) => { setSoldTo(event.target.value); setPage(1); }} />
        </div>
      </div>

      {report && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Revenue" value={formatCost(report.summary.revenue)} />
          <SummaryCard label="Net profit" value={formatCost(report.summary.net_profit)} />
          <SummaryCard label="Scrap losses" value={formatCost(report.summary.scrap_losses)} />
          <SummaryCard label="Remaining inventory cost" value={formatCost(report.summary.remaining_inventory_cost)} />
        </div>
      )}

      {report && report.summary.incomplete_sale_count > 0 && (
        <p className="m-0 text-body-sm text-fg-muted">
          {report.summary.incomplete_sale_count} sold {report.summary.incomplete_sale_count === 1 ? "item is" : "items are"} missing a sale price and {report.summary.incomplete_sale_count === 1 ? "is" : "are"} excluded from profit.
        </p>
      )}

      <div className="rounded-lg bg-surface p-3">
        <Tabs value={tab} onValueChange={(value) => setTab(value as ReportTab)} label="Profit reports">
          <TabList>
            <Tab value="items">Items</Tab>
            <Tab value="acquisitions">Acquisitions</Tab>
            <Tab value="suppliers">Suppliers</Tab>
          </TabList>
          <TabPanel value="items">
            <Table
              caption="Profit by item"
              columns={columns}
              empty={empty}
              getRowKey={(row) => row.id}
              rows={itemRows}
              framed={false}
              sort={itemSort}
              onSort={(next) => {
                setItemSort(next);
                setPage(1);
              }}
            />
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={sortedItems.length}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
            />
          </TabPanel>
          <TabPanel value="acquisitions">
            <Table
              caption="Profit by acquisition"
              columns={acquisitionColumns}
              empty={empty}
              getRowKey={(row) => row.id}
              rows={acquisitionRows}
              framed={false}
              sort={acquisitionSort}
              onSort={setAcquisitionSort}
            />
          </TabPanel>
          <TabPanel value="suppliers">
            <Table
              caption="Profit by supplier"
              columns={supplierColumns}
              empty={empty}
              getRowKey={(row) => row.supplier_name}
              rows={supplierRows}
              framed={false}
              sort={supplierSort}
              onSort={setSupplierSort}
            />
          </TabPanel>
        </Tabs>
      </div>
    </div>
  );
};
