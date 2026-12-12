import { type JSX, useEffect, useState } from "react";

import { request } from "@/api/request";
import { Badge, Icon, Pagination, SpinnerIcon, Table, useToast, type TableFilter, type TableSort } from "@/components";
import { useDebouncedValue } from "@/hooks";
import { type Item, type ItemPage, ItemCondition } from "@server/item/item.schema";
import { ListingDialog, type ListingAction } from "@/pages/ListingDialog";
import { emptyQueueCopy, queueColumns, queueColumnsWithFilters } from "@/pages/queueColumns";

export const QueuePage = () => {
  const [data, setData] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [highestAllocatedCost, setHighestAllocatedCost] = useState(0);
  const [availableConditions, setAvailableConditions] = useState<Partial<ItemCondition>[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [sort, setSort] = useState<TableSort | undefined>(undefined);
  const [filters, setFilters] = useState<TableFilter[]>([]);
  const debouncedSort = useDebouncedValue(sort);
  const debouncedFilters = useDebouncedValue(filters);
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState<ListingAction | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    const params = new URLSearchParams({
      page: page.toString(),
      page_size: pageSize.toString(),
      status: "ready_to_list",
    });

    if (debouncedSort) {
      params.set("sort", debouncedSort.columnId);
      params.set("order", debouncedSort.order);
    }

    for (const filter of debouncedFilters) {
      const column = queueColumns.find((entry) => entry.id === filter.columnId);

      if (column?.filter?.type === "range") {
        const [min, max] = filter.value.split(",");
        if (min !== undefined && Number.isFinite(Number(min))) params.set(filter.columnId, min);
        if (max !== undefined && Number.isFinite(Number(max))) params.set(`${filter.columnId}_max`, max);
        continue;
      }

      const value = filter.value.trim();
      if (value !== "") params.set(filter.columnId, value);
    }

    return request<ItemPage>(`/items?${params}`, { setLoading: setIsLoading }).then((result) => {
      if (!result.ok) {
        setData([]);
        setTotalItems(0);
        setHighestAllocatedCost(0);
        setAvailableConditions([]);
        setError(result.error);
        return;
      }

      setData(result.data.items);
      setTotalItems(result.data.total_items);
      setHighestAllocatedCost(result.data.highest_allocated_cost);
      setAvailableConditions(result.data.available_conditions);
      setError(null);
    });
  }, [page, pageSize, debouncedSort, debouncedFilters, revision]);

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
        ? <span>An error occurred while loading the queue. Please refresh the page.</span>
        : <span>{emptyQueueCopy(filters.length > 0)}</span>;

  const tableColumns = queueColumnsWithFilters(highestAllocatedCost, availableConditions);

  return (
    <>
      {action && (
        <ListingDialog
          action={action}
          onClose={() => {
            setAction(null);
            setRevision((current) => current + 1);
          }}
          onSaved={(mode) => {
            setAction(null);
            setRevision((current) => current + 1);
            if (mode === "list") {
              showToast({ variant: "success", title: "Item listed", body: "The platform listings are active." });
            }
          }}
        />
      )}
      <div className="rounded-lg bg-surface p-3">
        <Table
          caption="Queue"
          captionAside={<Badge variant="warning" dot>Ready to List</Badge>}
          columns={tableColumns}
          empty={spinnerOrMessage}
          getRowKey={(item) => item.id}
          rows={data}
          sort={sort}
          filters={filters}
          framed={false}
          onRowActivate={(item) => {
            if (item.listings.some((listing) => listing.status === "end_pending")) return;
            setAction({ mode: "list", item });
          }}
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
          onPageChange={(nextPage) => setPage(nextPage)}
          onPageSizeChange={(nextPageSize) => {
            setPageSize(nextPageSize);
            setPage(1);
          }}
        />
      </div>
    </>
  );
};
