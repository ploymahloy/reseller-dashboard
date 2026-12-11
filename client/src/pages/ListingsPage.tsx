import { type JSX, useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { request } from "@/api/request";
import { Button, Dialog, DialogBody, DialogClose, DialogDescription, DialogFooter, DialogTitle, Icon, ItemConditionBadge, Pagination, SpinnerIcon, Tab, TabList, TabPanel, Table, Tabs, TextField, useToast, type Column, type TableFilter, type TableSort } from "@/components";
import { focusRing } from "@/components/styles";
import { useDebouncedValue } from "@/hooks";
import { cx } from "@/utils/cx";
import { type Item, type ItemPage, isListingUrl, ItemCondition, ItemConditionLabel } from "@server/item/item.schema";
import { formatCost } from "@server/shared/utils";

const MONEY = /^\d+(\.\d{0,2})?$/;

const listingTabs = ["ready_to_list", "listed"] as const;
type ListingTab = (typeof listingTabs)[number];

const isListingTab = (value: string | null): value is ListingTab =>
  value === "ready_to_list" || value === "listed";

type ListingAction =
  | { mode: "list" | "edit"; item: Item }
  | { mode: "sold"; item: Item };

type ListingSave = ListingAction["mode"] | "take-down";

const conditionOptions = ItemCondition.options.map((value) => ({
  value,
  label: ItemConditionLabel[value],
}));

const dataColumns: Array<Column<Item>> = [
  { id: "name", header: "Name", width: "150px", filter: { type: "text" }, cell: (item) => item.name },
  { id: "acquisition_id", header: "Acquisition ID", width: "120px", filter: { type: "text" }, cell: (item) => item.acquisition_id },
  { id: "sku", header: "SKU", width: "170px", filter: { type: "text" }, cell: (item) => item.sku },
  {
    id: "allocated_cost",
    header: "Cost",
    align: "right",
    width: "100px",
    filter: { type: "range", min: 0, max: 0, step: 0.01 },
    cell: (item) => formatCost(item.allocated_cost),
  },
  {
    id: "condition",
    header: "Condition",
    width: "120px",
    filter: { type: "select", options: conditionOptions },
    cell: (item) => <ItemConditionBadge condition={item.condition} />,
  },
  {
    id: "list_price",
    header: "List price",
    align: "right",
    width: "120px",
    filter: { type: "range", min: 0, max: 0, step: 0.01 },
    cell: (item) => (item.list_price === null ? "N/A" : formatCost(item.list_price)),
  },
  {
    id: "listing_url",
    header: "Listing",
    width: "180px",
    filter: { type: "text" },
    cell: (item) => item.listing_url === "" ? "N/A" : (
      <a href={item.listing_url} target="_blank" rel="noopener noreferrer" className={cx("block max-w-44 truncate text-brand-fg underline", focusRing)}>
        {item.listing_url}
      </a>
    ),
  },
];

const emptyCopy = (tab: ListingTab, filtered: boolean) => {
  if (filtered) return "No items match these filters";
  return tab === "ready_to_list" ? "No items are ready to list" : "No listed items";
};

const readPrice = (value: string) => (MONEY.test(value) ? Number(value) : undefined);

export const ListingsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: ListingTab = isListingTab(tabParam) ? tabParam : "ready_to_list";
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
    const params = new URLSearchParams({
      page: page.toString(),
      page_size: pageSize.toString(),
      status: tab,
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
  }, [tab, page, pageSize, debouncedSort, debouncedFilters, revision]);

  const openPrice = (mode: "list" | "edit", item: Item) => {
    setAction({ mode, item });
  };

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
        : <span>{emptyCopy(tab, filters.length > 0)}</span>;

  const tableColumns: Array<Column<Item>> = [
    ...dataColumns.map((column) => {
      if (column.id === "allocated_cost" && column.filter?.type === "range") {
        return { ...column, filter: { ...column.filter, max: highestAllocatedCost } };
      }
      if (column.id === "list_price" && column.filter?.type === "range") {
        return { ...column, filter: { ...column.filter, max: highestListPrice } };
      }
      if (column.id === "condition" && column.filter?.type === "select") {
        return {
          ...column,
          filter: {
            ...column.filter,
            options: availableConditions.map((value) => ({
              value,
              label: ItemConditionLabel[value],
            })),
          },
        };
      }
      return column;
    }),
    {
      id: "actions",
      header: "Actions",
      align: "right",
      width: "250px",
      sortable: false,
      cell: (item) => (
        <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:justify-end">
          {item.status === "listed" ? (
            <>
              <Button variant="outline" onClick={() => openPrice("edit", item)}>Edit listing</Button>
              <Button variant="outline" onClick={() => setAction({ mode: "sold", item })}>Sold</Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => openPrice("list", item)}>List</Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      {action && (
        <ListingDialog
          action={action}
          onClose={() => setAction(null)}
          onSaved={(mode) => {
            setAction(null);
            setRevision((current) => current + 1);
            if (mode === "edit") {
              showToast({ variant: "success", title: "Listing updated", body: "List price and URL saved." });
            } else if (mode === "take-down") {
              showToast({ variant: "success", title: "Listing taken down", body: "Item returned to Ready to list." });
            } else if (mode === "sold") {
              showToast({ variant: "success", title: "Marked sold", body: "Item removed from Listed." });
            }
          }}
        />
      )}
      <div className="rounded-lg bg-surface p-3">
        <Tabs
          label="Listings"
          value={tab}
          onValueChange={(value) => {
            if (!isListingTab(value) || value === tab) return;
            setSearchParams((current) => {
              const next = new URLSearchParams(current);
              if (value === "ready_to_list") next.delete("tab");
              else next.set("tab", value);
              return next;
            }, { replace: true });
            setPage(1);
            setAction(null);
            setData([]);
            setTotalItems(0);
            setIsLoading(true);
          }}
        >
          <TabList>
            <Tab value="ready_to_list">Ready to list</Tab>
            <Tab value="listed">Listed</Tab>
          </TabList>
          <TabPanel value={tab}>
            <Table
              caption={tab === "ready_to_list" ? "Ready to list" : "Listed"}
              columns={tableColumns}
              empty={spinnerOrMessage}
              getRowKey={(item) => item.id}
              rows={data}
              sort={sort}
              filters={filters}
              framed={false}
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
          </TabPanel>
        </Tabs>
      </div>
    </>
  );
};

const ListingDialog = ({
  action,
  onClose,
  onSaved,
}: {
  action: ListingAction;
  onClose: () => void;
  onSaved: (mode: ListingSave) => void;
}) => {
  const { item } = action;
  const [price, setPrice] = useState(item.list_price === null ? "" : item.list_price.toFixed(2));
  const [listingUrl, setListingUrl] = useState(item.listing_url);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState<"save" | "take-down" | "sold" | null>(null);
  const saving = pending !== null;

  const submitPrice = () => {
    const parsed = readPrice(price);
    const url = listingUrl.trim();
    const priceInvalid = parsed === undefined;
    const urlInvalid = !isListingUrl(url);
    setPriceError(priceInvalid ? "Enter a list price of zero or more." : null);
    setUrlError(urlInvalid ? "Enter an http or https listing URL." : null);
    if (priceInvalid || urlInvalid || parsed === undefined) return;

    setSubmitError(null);
    setPending("save");
    const body = action.mode === "list"
      ? { status: "listed" as const, list_price: parsed, listing_url: url }
      : { list_price: parsed, listing_url: url };

    request<Item>(`/items/${item.id}`, { method: "PATCH", body }).then((result) => {
      setPending(null);
      if (!result.ok) {
        setSubmitError("Could not save this listing. Please try again.");
        return;
      }
      onSaved(action.mode === "list" ? "list" : "edit");
    });
  };

  const takeDown = () => {
    setSubmitError(null);
    setPending("take-down");
    request<Item>(`/items/${item.id}`, { method: "PATCH", body: { status: "ready_to_list" } }).then((result) => {
      setPending(null);
      if (!result.ok) {
        setSubmitError("Could not take down this listing. Please try again.");
        return;
      }
      onSaved("take-down");
    });
  };

  const markSold = () => {
    setSubmitError(null);
    setPending("sold");
    request<Item>(`/items/${item.id}`, { method: "PATCH", body: { status: "sold" } }).then((result) => {
      setPending(null);
      if (!result.ok) {
        setSubmitError("Could not mark this item sold. Please try again.");
        return;
      }
      onSaved("sold");
    });
  };

  const keptPrice = item.list_price === null ? "unset" : formatCost(item.list_price);
  const keptUrl = item.listing_url === "" ? "unset" : item.listing_url;
  const title = action.mode === "list" ? "List item" : action.mode === "edit" ? "Edit listing" : "Mark sold";

  return (
    <Dialog open onClose={onClose}>
      <div className="flex items-start gap-3 p-4">
        <div className="grid min-w-0 flex-1 gap-1">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {item.name}. Allocated cost {formatCost(item.allocated_cost)}.
          </DialogDescription>
        </div>
        <DialogClose />
      </div>
      {action.mode === "sold" ? (
        <>
          <DialogBody>
            <p>This item is marked sold and removed from Listed. Its list price stays {keptPrice}, and its listing URL stays {keptUrl}.</p>
            {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button loading={pending === "sold"} onClick={markSold}>Sold</Button>
          </DialogFooter>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submitPrice();
          }}
        >
          <DialogBody>
            <div className="grid gap-3">
              <TextField
                label="List price"
                inputMode="decimal"
                required
                value={price}
                error={priceError ?? undefined}
                onChange={(event) => {
                  setPrice(event.target.value);
                  setPriceError(null);
                }}
              />
              <TextField
                label="Listing URL"
                inputMode="url"
                required
                value={listingUrl}
                error={urlError ?? undefined}
                onChange={(event) => {
                  setListingUrl(event.target.value);
                  setUrlError(null);
                }}
              />
            </div>
            {action.mode === "edit" && (
              <p className="mt-3 text-fg-muted">This item returns to Ready to list. Its list price stays {keptPrice}, and its listing URL stays {keptUrl}.</p>
            )}
            {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
          </DialogBody>
          <DialogFooter>
            {action.mode === "edit" && (
              <Button type="button" variant="outline" className="mr-auto" loading={pending === "take-down"} disabled={saving} onClick={takeDown}>
                Take down
              </Button>
            )}
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={pending === "save"} disabled={saving}>{action.mode === "list" ? "List" : "Save"}</Button>
          </DialogFooter>
        </form>
      )}
    </Dialog>
  );
};
