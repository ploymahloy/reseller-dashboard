import { type JSX, useEffect, useMemo, useState } from "react";

import { type LoadState } from "@/api/loadState";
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
import { type ItemStatus } from "shared/item.schema";
import { type ProfitReport } from "shared/report.schema";
import { formatCost, formatNumericDate } from "shared/utils";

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
  { id: "supplier_name", header: "Supplier", cell: (row) => row.supplier_name, stackCell: () => null },
  { id: "acquisition_id", header: "Acquisition", width: "120px", stack: "badge", cell: (row) => row.acquisition_id },
  {
    id: "status",
    header: "Status",
    width: "140px",
    cell: (row) => <ItemStatusBadge status={row.status as ItemStatus} />,
    stackCell: () => null
  },
  { id: "allocated_cost", header: "Cost", align: "right", width: "110px", cell: (row) => formatCost(row.allocated_cost), stackCell: () => null },
  { id: "sold_price", header: "Sold price", align: "right", width: "120px", cell: (row) => moneyCell(row.sold_price), stackCell: () => null },
  { id: "profit", header: "Profit", align: "right", width: "110px", cell: (row) => profitCell(row.profit) },
  {
    id: "sold_at",
    header: "Sold",
    width: "160px",
    cell: (row) => (row.sold_at === null ? "—" : formatNumericDate(row.sold_at)),
  },
];

const acquisitionColumns: Array<Column<ProfitReport["acquisitions"][number]>> = [
  { id: "supplier_name", header: "Supplier", stack: "title", cell: (row) => row.supplier_name },
  { id: "id", header: "ID", width: "80px", stack: "badge", cell: (row) => row.id },
  { id: "purchase_date", header: "Purchased", width: "160px", cell: (row) => formatNumericDate(row.purchase_date) },
  { id: "cost", header: "Cost", align: "right", cell: (row) => formatCost(row.cost) },
  { id: "revenue", header: "Revenue", align: "right", cell: (row) => formatCost(row.revenue) },
  { id: "profit", header: "Profit", align: "right", cell: (row) => profitCell(row.profit) },
];

const supplierColumns: Array<Column<ProfitReport["suppliers"][number]>> = [
  { id: "supplier_name", header: "Supplier", stack: "title", cell: (row) => row.supplier_name },
  { id: "acquisition_count", header: "Lots", width: "80px", cell: (row) => row.acquisition_count, stackCell: () => null },
  { id: "cost", header: "Cost", align: "right", cell: (row) => formatCost(row.cost) },
  { id: "revenue", header: "Revenue", align: "right", cell: (row) => formatCost(row.revenue) },
  { id: "profit", header: "Profit", align: "right", cell: (row) => profitCell(row.profit) },
];

const dateFiltersClass = "grid min-w-0 grid-cols-1 gap-3 @min-[24rem]:grid-cols-2";

export const ReportsPage = (): JSX.Element => {
  const [soldFrom, setSoldFrom] = useState("");
  const [soldTo, setSoldTo] = useState("");
  const [tab, setTab] = useState<ReportTab>("items");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [itemSort, setItemSort] = useState<TableSort>();
  const [acquisitionSort, setAcquisitionSort] = useState<TableSort>();
  const [supplierSort, setSupplierSort] = useState<TableSort>();
  const [loadState, setLoadState] = useState<LoadState<ProfitReport>>({ status: "loading" });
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
    setLoadState({ status: "loading" });
    const result = await request<ProfitReport>(`/reports/profit${query}`);
    if (!result.ok) {
      setLoadState({ status: "error", error: result.error });
      return;
    }
    setLoadState({ status: "ready", data: result.data });
  };

  const report = loadState.status === "ready" ? loadState.data : null;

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

  const empty = loadState.status === "loading" ? (
    <SpinnerIcon />
  ) : loadState.status === "error" ? (
    <span>An error occurred while loading the profit report. Please refresh the page.</span>
  ) : (
    <span>No sales or scrap losses in this range yet.</span>
  );

  const dateFilters = (
    <div className="grid min-w-0 gap-3">
      <div className={dateFiltersClass}>
        <TextField
          label="Sold from"
          type="date"
          value={soldFrom}
          className="min-w-0 max-w-full"
          onChange={(event) => { setSoldFrom(event.target.value); setPage(1); }}
        />
        <TextField
          label="Sold to"
          type="date"
          value={soldTo}
          className="min-w-0 max-w-full"
          onChange={(event) => { setSoldTo(event.target.value); setPage(1); }}
        />
      </div>
      {report && report.summary.incomplete_sale_count > 0 && (
        <p className="m-0 text-body-sm text-fg-muted wrap-break-word">
          {report.summary.incomplete_sale_count} sold {report.summary.incomplete_sale_count === 1 ? "item is" : "items are"} missing a sale price and {report.summary.incomplete_sale_count === 1 ? "is" : "are"} excluded from profit.
        </p>
      )}
    </div>
  );

  const footerLabel = report ? (
    <span className="grid min-w-0 gap-1">
      <span>Net profit</span>
      <span className="text-caption font-normal text-fg-muted wrap-break-word">
        Scrap losses {formatCost(report.summary.scrap_losses)}
      </span>
    </span>
  ) : null;

  const itemFooter = report && footerLabel
    ? {
      label: footerLabel,
      values: {
        allocated_cost: formatCost(report.summary.cost),
        sold_price: formatCost(report.summary.revenue),
        profit: profitCell(report.summary.net_profit),
      },
    }
    : undefined;

  const rollupFooter = report && footerLabel
    ? {
      label: footerLabel,
      values: {
        cost: formatCost(report.summary.cost),
        revenue: formatCost(report.summary.revenue),
        profit: profitCell(report.summary.net_profit),
      },
    }
    : undefined;

  return (
    <div className="grid gap-4">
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
              footer={itemFooter}
              getRowKey={(row) => row.id}
              rows={itemRows}
              framed={false}
              sort={itemSort}
              toolbar={dateFilters}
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
              footer={rollupFooter}
              getRowKey={(row) => row.id}
              rows={acquisitionRows}
              framed={false}
              sort={acquisitionSort}
              toolbar={dateFilters}
              onSort={setAcquisitionSort}
            />
          </TabPanel>
          <TabPanel value="suppliers">
            <Table
              caption="Profit by supplier"
              columns={supplierColumns}
              empty={empty}
              footer={rollupFooter}
              getRowKey={(row) => row.supplier_name}
              rows={supplierRows}
              framed={false}
              sort={supplierSort}
              toolbar={dateFilters}
              onSort={setSupplierSort}
            />
          </TabPanel>
        </Tabs>
      </div>
    </div>
  );
};
