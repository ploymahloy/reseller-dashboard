import { type JSX, useEffect, useState } from "react";

import { request } from "@/api/request";
import { type Acquisition, type AcquisitionPage, type ManifestJsonb } from "@server/acquisition/acquisition.schema";
import { Button, Icon, FileIcon, SpinnerIcon, Pagination, Table, type Column, type TableSort, type TableFilter, Dialog, DialogBody, DialogDescription, DialogTitle } from "@/components";
import { formatCost, formatDate } from "@server/shared/utils";

const columns: Array<Column<Acquisition>> = [
  { id: "id", header: "ID", width: "80px", filter: { type: "text" }, cell: (acquisition) => acquisition.id },
  { id: "supplier_name", header: "Supplier Name", filter: { type: "text" }, cell: (acquisition) => acquisition.supplier_name },
  { id: "purchase_date", header: "Purchase Date", width: "190px", filter: { type: "text" }, cell: (acquisition) => formatDate(acquisition.purchase_date) },
  {
    id: "purchase_price",
    header: "Purchase Price",
    align: "right",
    width: "130px",
    filter: { type: "range", min: 0, max: 0, step: 0.01 },
    cell: (acquisition) => formatCost(acquisition.purchase_price)
  },
  {
    id: "freight_cost",
    header: "Freight Cost",
    align: "right",
    width: "120px",
    filter: { type: "range", min: 0, max: 0, step: 0.01 },
    cell: (acquisition) => formatCost(acquisition.freight_cost)
  },
  { id: "notes", header: "Notes", filter: { type: "text" }, cell: (acquisition) => acquisition.notes ?? "" }
];

export const AcquisitionsPage = () => {
  // Data state
  const [data, setData] = useState<Acquisition[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [selectedManifest, setSelectedManifest] = useState<ManifestJsonb | null>(null);
  const [highestPurchasePrice, setHighestPurchasePrice] = useState(0);
  const [highestFreightCost, setHighestFreightCost] = useState(0);

  // Request states
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [sort, setSort] = useState<TableSort | undefined>(undefined);
  const [filters, setFilters] = useState<TableFilter[]>([]);

  useEffect(() => {
    const params = new URLSearchParams({
      page: page.toString(),
      page_size: pageSize.toString()
    });

    if (sort) {
      params.set("sort", sort.columnId);
      params.set("order", sort.order);
    }

    for (const filter of filters) {
      const column = columns.find((entry) => entry.id === filter.columnId);

      if (column?.filter?.type === "range") {
        const [min, max] = filter.value.split(",");
        if (min !== undefined && Number.isFinite(Number(min))) params.set(filter.columnId, min);
        if (max !== undefined && Number.isFinite(Number(max))) params.set(`${filter.columnId}_max`, max);
        continue;
      }

      const value = filter.value.trim();
      if (value !== "") params.set(filter.columnId, value);
    }

    return request<AcquisitionPage>(`/acquisitions?${params}`, { setLoading: setIsLoading }).then((result) => {
      if (!result.ok) {
        setData([]);
        setTotalItems(0);
        setHighestPurchasePrice(0);
        setHighestFreightCost(0);
        setError(result.error);
        return;
      }

      setData(result.data.acquisitions);
      setTotalItems(result.data.total_items);
      setHighestPurchasePrice(result.data.highest_purchase_price);
      setHighestFreightCost(result.data.highest_freight_cost);
      setError(null);
    });
  }, [page, pageSize, sort, filters]);

  const spinnerOrMessage: JSX.Element =
    isLoading
      ? (
        <>
          <Icon size="xl">
            <SpinnerIcon />
          </Icon>
          <span className="sr-only">Loading</span>
        </>
      )
      : error
        ? <p>An error occurred while loading the acquisitions. Please refresh the page.</p>
        : <p>{filters.length > 0 ? "No acquisitions match these filters" : "No acquisitions"}</p>;

  const tableColumns: Array<Column<Acquisition>> = [
    columns[0]!,
    {
      id: "manifest",
      header: "Manifest",
      align: "center",
      width: "120px",
      sortable: false,
      cell: (acquisition) => {
        if (acquisition.manifest) {
          return (
            <Button variant="outline" onClick={() => setSelectedManifest(acquisition.manifest)}>
              <Icon><FileIcon /></Icon>
              <span className="sr-only">View manifest</span>
            </Button>
          );
        }
        return (
          <>
            <span className="text-fg-muted">N/A</span>
            <span className="sr-only">No manifest available.</span>
          </>
        );
      }
    },
    ...columns.slice(1).map((column) => {
      if (column.id === "purchase_price" && column.filter?.type === "range") {
        return { ...column, filter: { ...column.filter, max: highestPurchasePrice } };
      }
      if (column.id === "freight_cost" && column.filter?.type === "range") {
        return { ...column, filter: { ...column.filter, max: highestFreightCost } };
      }
      return column;
    })
  ];

  return (
    <>
      {selectedManifest && (
        <Dialog open onClose={() => setSelectedManifest(null)} className="w-max">
          <DialogBody>
            <DialogTitle className="text-center">Manifest</DialogTitle>
            <DialogDescription>
              <pre className="whitespace-pre-wrap">{JSON.stringify(selectedManifest, null, 2)}</pre>
            </DialogDescription>
          </DialogBody>
        </Dialog>
      )}
      <div className="bg-white rounded-lg p-4">
        <Table
          caption="Acquisitions"
          columns={tableColumns}
          empty={spinnerOrMessage}
          getRowKey={(acquisition) => acquisition.id}
          rows={data}
          sort={sort}
          filters={filters}
          onSort={({ columnId, order }) => {
            setSort({ columnId, order });
            setPage(1);
          }}
          onFilter={(next) => {
            setFilters((current) => {
              const rest = current.filter((entry) => entry.columnId !== next.columnId);
              if (next.value.trim() === "") return rest.length === current.length ? current : rest;
              return [...rest, next];
            });
            setPage(1);
          }}
        />
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          onPageChange={(page) => setPage(page)}
          onPageSizeChange={(nextPageSize) => {
            setPageSize(nextPageSize);
            setPage(1);
          }}
        />
      </div>
    </>
  );
};
