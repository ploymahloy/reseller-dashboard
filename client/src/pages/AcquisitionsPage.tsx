import { type JSX, useCallback, useEffect, useState } from "react";

import { request } from "@/api/request";
import { type Acquisition, type AcquisitionPage, type ManifestJsonb } from "@server/acquisition/acquisition.schema";
import {
  type Item,
  type ItemPage,
  ItemConditionLabel,
  ItemStatusLabel,
} from "@server/item/item.schema";
import {
  Button,
  Dialog,
  DialogBody,
  DialogDescription,
  DialogTitle,
  FileIcon,
  Icon,
  Pagination,
  SpinnerIcon,
  Table,
  type Column,
  type TableFilter,
  type TableSort,
} from "@/components";
import { formatCost, formatDate } from "@server/shared/utils";
import { ItemStatusDialog } from "./ItemStatusDialog";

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

type ItemsCacheEntry =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: Item[] };

type ItemsCache = Record<number, ItemsCacheEntry>;

const AcquisitionItemsPanel = ({
  acquisitionId,
  cache,
  onCacheUpdate,
  onEdit,
}: {
  acquisitionId: number;
  cache: ItemsCache;
  onCacheUpdate: (acquisitionId: number, entry: ItemsCacheEntry) => void;
  onEdit: (item: Item) => void;
}) => {
  const entry = cache[acquisitionId];

  useEffect(() => {
    const existing = cache[acquisitionId];
    if (existing?.status === "ready" || existing?.status === "error") return;

    if (!existing) {
      onCacheUpdate(acquisitionId, { status: "loading" });
    }

    return request<ItemPage>(`/items?acquisition_id=${acquisitionId}`).then((result) => {
      if (!result.ok) {
        onCacheUpdate(acquisitionId, { status: "error" });
        return;
      }
      onCacheUpdate(acquisitionId, { status: "ready", items: result.data.items });
    });
    // Fetch once per mount for this acquisition; cache hits skip the request above.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avoid aborting in-flight fetch when cache flips to loading
  }, [acquisitionId]);

  if (!entry || entry.status === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-4 text-fg-muted">
        <Icon size="xl">
          <SpinnerIcon />
        </Icon>
        <span className="sr-only">Loading inventory</span>
      </div>
    );
  }

  if (entry.status === "error") {
    return <p className="py-2 text-body text-fg-muted">Could not load inventory items.</p>;
  }

  const { items } = entry;

  return (
    <>
      {items.length === 0 ? (
        <p className="text-fg-muted">No items in this acquisition.</p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {items.map((item) => (
            <li
              key={item.id}
              className="grid gap-1 border-b border-border pb-3 last:border-b-0 last:pb-0"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 font-medium text-fg">{item.name}</div>
                <Button variant="outline" onClick={() => onEdit(item)}>
                  Edit
                </Button>
              </div>
              <dl className="m-0 grid gap-1 text-body-sm text-fg-muted sm:grid-cols-2">
                <div className="flex justify-between gap-2 sm:block">
                  <dt className="inline text-label">SKU</dt>
                  <dd className="m-0 inline sm:mt-0.5 sm:block">{item.sku}</dd>
                </div>
                <div className="flex justify-between gap-2 sm:block">
                  <dt className="inline text-label">Cost</dt>
                  <dd className="m-0 inline tabular-nums sm:mt-0.5 sm:block">{formatCost(item.allocated_cost)}</dd>
                </div>
                <div className="flex justify-between gap-2 sm:block">
                  <dt className="inline text-label">Condition</dt>
                  <dd className="m-0 inline sm:mt-0.5 sm:block">{ItemConditionLabel[item.condition]}</dd>
                </div>
                <div className="flex justify-between gap-2 sm:block">
                  <dt className="inline text-label">Status</dt>
                  <dd className="m-0 inline sm:mt-0.5 sm:block">{ItemStatusLabel[item.status]}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

export const AcquisitionsPage = () => {
  // Data state
  const [data, setData] = useState<Acquisition[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [selectedManifest, setSelectedManifest] = useState<ManifestJsonb | null>(null);
  const [highestPurchasePrice, setHighestPurchasePrice] = useState(0);
  const [highestFreightCost, setHighestFreightCost] = useState(0);
  const [itemsCache, setItemsCache] = useState<ItemsCache>({});
  const [expandedRowKeys, setExpandedRowKeys] = useState<Array<string | number>>([]);
  const [editingItem, setEditingItem] = useState<Item | null>(null);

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

  const updateItemsCache = useCallback((acquisitionId: number, entry: ItemsCacheEntry) => {
    setItemsCache((current) => ({ ...current, [acquisitionId]: entry }));
  }, []);

  const replaceCachedItem = useCallback((updated: Item) => {
    setItemsCache((current) => {
      const entry = current[updated.acquisition_id];
      if (entry?.status !== "ready") return current;
      return {
        ...current,
        [updated.acquisition_id]: {
          status: "ready",
          items: entry.items.map((item) => (item.id === updated.id ? updated : item)),
        },
      };
    });
  }, []);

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
          <span className="inline-flex h-9 items-center justify-center text-fg-muted">
            N/A
            <span className="sr-only">No manifest available.</span>
          </span>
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
      {editingItem && (
        <ItemStatusDialog
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={(updated) => {
            replaceCachedItem(updated);
            setEditingItem(null);
          }}
        />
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
          expandedRowKeys={expandedRowKeys}
          onExpandedRowKeysChange={setExpandedRowKeys}
          renderExpandedRow={(acquisition) => (
            <AcquisitionItemsPanel
              acquisitionId={acquisition.id}
              cache={itemsCache}
              onCacheUpdate={updateItemsCache}
              onEdit={setEditingItem}
            />
          )}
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
