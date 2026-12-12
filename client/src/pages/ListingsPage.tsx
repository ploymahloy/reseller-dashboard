import { type JSX, useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router";

import { request } from "@/api/request";
import { Icon, Pagination, SpinnerIcon, useToast, type TableFilter, type TableSort } from "@/components";
import { useDebouncedValue } from "@/hooks";
import { type Item, type ItemPage, ItemCondition } from "@server/item/item.schema";
import { type Listing, ListingPlatformLabel } from "@server/listing/listing.schema";
import { ListingDialog, type ListingAction } from "@/pages/ListingDialog";
import { ListingItemCard } from "@/pages/ListingItemCard";
import { ListedToolbar } from "@/pages/ListedToolbar";
import { dataColumns, emptyListingCopy, listingColumnsWithFilters } from "@/pages/listingColumns";
import { listingsTabRedirect } from "@/pages/listingsRedirect";

export const ListingsPage = () => {
  const [searchParams] = useSearchParams();
  const redirect = listingsTabRedirect(searchParams.get("tab"));
  const [data, setData] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [highestAllocatedCost, setHighestAllocatedCost] = useState(0);
  const [highestListPrice, setHighestListPrice] = useState(0);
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
    if (redirect) return;

    const params = new URLSearchParams({
      page: page.toString(),
      page_size: pageSize.toString(),
      status: "listed",
      pending_takedown: "true",
    });

    if (debouncedSort) {
      params.set("sort", debouncedSort.columnId);
      params.set("order", debouncedSort.order);
    }

    for (const filter of debouncedFilters) {
      const column = dataColumns.find((entry) => entry.id === filter.columnId);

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
        setHighestListPrice(0);
        setAvailableConditions([]);
        setError(result.error);
        return;
      }

      setData(result.data.items);
      setTotalItems(result.data.total_items);
      setHighestAllocatedCost(result.data.highest_allocated_cost);
      setHighestListPrice(result.data.highest_list_price);
      setAvailableConditions(result.data.available_conditions);
      setError(null);
    });
  }, [redirect, page, pageSize, debouncedSort, debouncedFilters, revision]);

  const openPrice = (mode: "list" | "edit", item: Item) => {
    setAction({ mode, item });
  };

  if (redirect) return <Navigate to={redirect} replace />;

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
        ? <span>An error occurred while loading the listings. Please refresh the page.</span>
        : <span>{emptyListingCopy("listed", filters.length > 0)}</span>;

  const tableColumns = listingColumnsWithFilters(highestAllocatedCost, highestListPrice, availableConditions);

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
            if (mode === "edit") {
              showToast({ variant: "success", title: "Listing updated", body: "Platform listings saved." });
            } else if (mode === "take-down") {
              showToast({ variant: "success", title: "Listing taken down", body: "Item returned to Queue." });
            } else if (mode === "sold") {
              showToast({ variant: "success", title: "Marked sold", body: "Other listings are waiting to be taken down." });
            } else if (mode === "confirm") {
              showToast({ variant: "success", title: "Listing ended", body: "That platform is marked down." });
            } else if (mode === "list") {
              showToast({ variant: "success", title: "Item listed", body: "The platform listings are active." });
            }
          }}
        />
      )}
      <div className="rounded-lg bg-surface p-3">
        <ListedToolbar
          columns={tableColumns}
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
        >
          {data.length === 0 ? (
            <div className="flex min-h-40 items-center justify-center py-6 text-fg-muted">
              {spinnerOrMessage}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {data.map((item) => (
                <ListingItemCard
                  key={item.id}
                  item={item}
                  onActivate={(next) => openPrice("edit", next)}
                  onRetry={(listing) => {
                    request<Listing>(`/listings/${listing.id}/retry`, { method: "POST" }).then((result) => {
                      if (!result.ok) {
                        showToast({ variant: "error", title: "Retry failed", body: "The marketplace did not accept this listing." });
                        setRevision((current) => current + 1);
                        return;
                      }
                      setRevision((current) => current + 1);
                      showToast({ variant: "success", title: "Listing retried", body: `${ListingPlatformLabel[listing.platform]} was submitted again.` });
                    });
                  }}
                  onSold={(next) => setAction({ mode: "sold", item: next })}
                  onConfirmDown={(next, listing) => setAction({ mode: "confirm", item: next, listing })}
                />
              ))}
            </div>
          )}
        </ListedToolbar>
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
