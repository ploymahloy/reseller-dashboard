import { type JSX, useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { request } from "@/api/request";
import { Button, Dialog, DialogBody, DialogClose, DialogDescription, DialogFooter, DialogTitle, Icon, ItemConditionBadge, Pagination, Select, SpinnerIcon, Tab, TabList, TabPanel, Table, Tabs, Textarea, TextField, useToast, type Column, type TableFilter, type TableSort } from "@/components";
import { focusRing } from "@/components/styles";
import { useDebouncedValue } from "@/hooks";
import { cx } from "@/utils/cx";
import { type Item, type ItemPage, isListingUrl, ItemCondition, ItemConditionLabel } from "@server/item/item.schema";
import { type Listing, isApiPlatform, ListingPlatform, ListingPlatformLabel } from "@server/listing/listing.schema";
import { ListingItemCard } from "@/pages/ListingItemCard";
import { ListedToolbar } from "@/pages/ListedToolbar";
import { MarketplacePanel } from "@/pages/MarketplacePanel";
import { formatCost } from "@server/shared/utils";

const MONEY = /^\d+(\.\d{0,2})?$/;

const listingTabs = ["ready_to_list", "listed"] as const;
type ListingTab = (typeof listingTabs)[number];

const isListingTab = (value: string | null): value is ListingTab =>
  value === "ready_to_list" || value === "listed";

type ListingAction =
  | { mode: "list" | "edit" | "sold"; item: Item }
  | { mode: "confirm"; item: Item; listing: Listing };

type ListingSave = "list" | "edit" | "sold" | "take-down" | "confirm";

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
    header: "Listings",
    width: "220px",
    filter: { type: "text" },
    cell: (item) => item.listings.length === 0 ? "N/A" : (
      <span className="flex min-w-0 flex-col gap-1">
        {item.listings.map((listing) => (
          <span key={listing.id} className="block max-w-52 truncate">
            <span className="text-fg-muted">{ListingPlatformLabel[listing.platform]}: </span>
            {listing.url === "" ? listing.status : (
              <a href={listing.url} target="_blank" rel="noopener noreferrer" className={cx("text-brand-fg underline", focusRing)}>
                {listing.url}
              </a>
            )}
            {listing.last_error && <span className="block truncate text-caption text-error-fg">{listing.last_error}</span>}
          </span>
        ))}
      </span>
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
    if (tab === "listed") params.set("pending_takedown", "true");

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
      stack: "action",
      cell: (item) => {
        const retries = item.listings.filter((listing) => listing.last_error);
        const pendingEnds = item.listings.filter((listing) => listing.status === "end_pending");
        const listed = item.status === "listed";
        if (retries.length === 0 && pendingEnds.length === 0 && !listed) return null;

        return (
          <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {retries.map((listing) => (
              <Button key={`retry-${listing.id}`} variant="outline" onClick={() => {
                request<Listing>(`/listings/${listing.id}/retry`, { method: "POST" }).then((result) => {
                  if (!result.ok) {
                    showToast({ variant: "error", title: "Retry failed", body: "The marketplace did not accept this listing." });
                    setRevision((current) => current + 1);
                    return;
                  }
                  setRevision((current) => current + 1);
                  showToast({ variant: "success", title: "Listing retried", body: `${ListingPlatformLabel[listing.platform]} was submitted again.` });
                });
              }}>
                Retry {ListingPlatformLabel[listing.platform]}
              </Button>
            ))}
            {pendingEnds.map((listing) => (
              <Button key={listing.id} variant="outline" onClick={() => setAction({ mode: "confirm", item, listing })}>
                {ListingPlatformLabel[listing.platform]} is down
              </Button>
            ))}
            {listed ? (
              <>
                <Button variant="outline" onClick={() => openPrice("edit", item)}>Edit listing</Button>
                <Button variant="outline" onClick={() => setAction({ mode: "sold", item })}>Sold</Button>
              </>
            ) : null}
          </div>
        );
      },
    },
  ];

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
              showToast({ variant: "success", title: "Listing taken down", body: "Item returned to Ready to list." });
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
      <MarketplacePanel />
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
            {tab === "listed" ? (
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
            ) : (
              <Table
                caption="Ready to list"
                columns={tableColumns}
                empty={spinnerOrMessage}
                getRowKey={(item) => item.id}
                rows={data}
                sort={sort}
                filters={filters}
                framed={false}
                onRowActivate={(item) => {
                  if (item.listings.some((listing) => listing.status === "end_pending")) return;
                  openPrice("list", item);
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
            )}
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

type ListingDraft = {
  key: string;
  id: number | null;
  platform: ListingPlatform;
  price: string;
  url: string;
  status: Listing["status"];
  locked: boolean;
  categoryId: string;
  aspects: string;
};

const listingDrafts = (item: Item): ListingDraft[] => {
  if (item.listings.length === 0) {
    return [{
      key: "new-0",
      id: null,
      platform: "ebay",
      price: item.list_price === null ? "" : item.list_price.toFixed(2),
      url: "",
      status: "draft",
      locked: false,
      categoryId: "",
      aspects: "",
    }];
  }

  return item.listings.map((listing) => ({
    key: String(listing.id),
    id: listing.id,
    platform: listing.platform,
    price: listing.price.toFixed(2),
    url: listing.url,
    status: listing.status,
    locked: listing.status === "sold" || listing.status === "end_pending",
    categoryId: listing.category_id ?? "",
    aspects: listing.details.aspects.map((aspect) => `${aspect.name}=${aspect.value}`).join("\n"),
  }));
};

const aspectPairs = (value: string) =>
  value.split("\n").flatMap((line) => {
    const [name, ...rest] = line.split("=");
    const aspectValue = rest.join("=").trim();
    if (!name?.trim() || aspectValue === "") return [];
    return [{ name: name.trim(), value: aspectValue }];
  });

const send = <T,>(url: string, options: { method?: string; body?: unknown }) =>
  new Promise<{ ok: true; data: T } | { ok: false; error: Error }>((resolve) => {
    request<T>(url, options).then(resolve);
  });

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
  const [rows, setRows] = useState<ListingDraft[]>(() => listingDrafts(item));
  const [images, setImages] = useState("");
  useEffect(() => {
    return request<{ urls: string[] }>(`/items/${item.id}/images`).then((result) => {
      if (result.ok) setImages(result.data.urls.join("\n"));
    });
  }, [item.id]);
  const [soldListingId, setSoldListingId] = useState<string>(() => {
    const active = item.listings.find((listing) => listing.status === "active") ?? item.listings[0];
    return active ? String(active.id) : "";
  });
  const [priceError, setPriceError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState<"save" | "take-down" | "sold" | "confirm" | null>(null);
  const saving = pending !== null;
  const usedPlatforms = new Set(rows.map((row) => row.platform));
  const nextPlatform = ListingPlatform.options.find((platform) => !usedPlatforms.has(platform));
  const title = action.mode === "list"
    ? "List item"
    : action.mode === "edit"
      ? "Edit listings"
      : action.mode === "confirm"
        ? "Confirm takedown"
        : "Mark sold";

  const saveRows = async () => {
    const parsed = readPrice(price);
    setPriceError(parsed === undefined ? "Enter a list price of zero or more." : null);
    if (parsed === undefined) return;

    const invalid = rows.find((row) => !row.locked && row.url.trim() !== "" && !isListingUrl(row.url.trim()));
    const activeCount = rows.filter((row) => !row.locked && isListingUrl(row.url.trim())).length;
    const canSaveDraft = rows.some((row) => !row.locked && isApiPlatform(row.platform));
    setRowError(invalid ? "Each listing URL must be http or https." : activeCount === 0 && !canSaveDraft ? "Add at least one listing URL." : null);
    if (invalid || (activeCount === 0 && !canSaveDraft)) return;

    setSubmitError(null);
    setPending("save");
    const urls = images.split("\n").map((url) => url.trim()).filter((url) => url !== "");
    if (urls.length > 0) {
      const savedImages = await send<{ urls: string[] }>(`/items/${item.id}/images`, { method: "PUT", body: { urls } });
      if (!savedImages.ok) {
        setPending(null);
        setSubmitError("Image URLs must be https.");
        return;
      }
    }
    const priced = await send<Item>(`/items/${item.id}`, { method: "PATCH", body: { list_price: parsed } });
    if (!priced.ok) {
      setPending(null);
      setSubmitError("Could not save this listing. Please try again.");
      return;
    }

    for (const row of rows) {
      if (row.locked) continue;
      const original = item.listings.find((listing) => listing.id === row.id);
      const body = {
        platform: row.platform,
        price: readPrice(row.price) ?? parsed,
        url: row.url.trim(),
        status: isListingUrl(row.url.trim()) ? "active" as const : "draft" as const,
        category_id: row.categoryId.trim() === "" ? null : row.categoryId.trim(),
        details: {
          aspects: aspectPairs(row.aspects),
          ...(original?.details.dimensions ? { dimensions: original.details.dimensions } : {}),
          ...(original?.details.offer_id ? { offer_id: original.details.offer_id } : {}),
        },
      };
      const result = row.id === null
        ? await send<Listing>(`/items/${item.id}/listings`, { method: "POST", body })
        : await send<Listing>(`/listings/${row.id}`, { method: "PATCH", body });
      if (!result.ok) {
        setPending(null);
        setSubmitError(result.error.message === "HTTP 409"
          ? "This item already has a listing on that platform."
          : "Could not save this listing. Please try again.");
        return;
      }
    }

    setPending(null);
    onSaved(activeCount > 0 && action.mode === "list" ? "list" : "edit");
  };

  const takeDown = async () => {
    const active = item.listings.filter((listing) => listing.status === "active");
    setSubmitError(null);
    setPending("take-down");
    for (const listing of active) {
      const result = await send<Listing>(`/listings/${listing.id}/end`, { method: "POST" });
      if (!result.ok) {
        setPending(null);
        setSubmitError("Could not take down this listing. Please try again.");
        return;
      }
    }
    setPending(null);
    onSaved("take-down");
  };

  const markSold = async () => {
    if (soldListingId === "") {
      setSubmitError("Choose the platform that sold.");
      return;
    }
    setSubmitError(null);
    setPending("sold");
    const result = await send<Listing>(`/listings/${soldListingId}/sold`, { method: "POST" });
    setPending(null);
    if (!result.ok) {
      setSubmitError("Could not mark this item sold. Please try again.");
      return;
    }
    onSaved("sold");
  };

  const confirmDown = async () => {
    if (action.mode !== "confirm") return;
    setSubmitError(null);
    setPending("confirm");
    const result = await send<Listing>(`/listings/${action.listing.id}/confirm`, { method: "POST" });
    setPending(null);
    if (!result.ok) {
      setSubmitError("Could not confirm this takedown. Please try again.");
      return;
    }
    onSaved("confirm");
  };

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
      {action.mode === "confirm" ? (
        <>
          <DialogBody>
            <p>
              Confirm {ListingPlatformLabel[action.listing.platform]} is no longer for sale.
              {action.listing.url === "" ? "" : ` ${action.listing.url}`}
            </p>
            {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button loading={pending === "confirm"} onClick={() => void confirmDown()}>Confirm</Button>
          </DialogFooter>
        </>
      ) : action.mode === "sold" ? (
        <>
          <DialogBody>
            <p>The platform that sold is marked sold. Every other active listing waits until you confirm it is down.</p>
            <div className="mt-3">
              <Select
                label="Sold on"
                value={soldListingId}
                onChange={(event) => setSoldListingId(event.target.value)}
              >
                {item.listings.filter((listing) => listing.status === "active" || listing.status === "end_pending").map((listing) => (
                  <option key={listing.id} value={listing.id}>{ListingPlatformLabel[listing.platform]}</option>
                ))}
              </Select>
            </div>
            {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button loading={pending === "sold"} onClick={() => void markSold()}>Sold</Button>
          </DialogFooter>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void saveRows();
          }}
        >
          <DialogBody>
            <div className="grid gap-3">
              <Textarea
                label="Image URLs"
                value={images}
                hint="One public https URL per line. Required before publishing."
                onChange={(event) => setImages(event.target.value)}
              />
              <TextField
                label="Asking price"
                inputMode="decimal"
                required
                value={price}
                error={priceError ?? undefined}
                onChange={(event) => {
                  setPrice(event.target.value);
                  setPriceError(null);
                }}
              />
              {rows.map((row) => (
                <div key={row.key} className="grid gap-2 rounded-md border border-border p-3">
                  <Select
                    label="Platform"
                    value={row.platform}
                    disabled={row.locked || row.id !== null}
                    onChange={(event) => {
                      const platform = ListingPlatform.safeParse(event.target.value);
                      if (!platform.success) return;
                      setRows((current) => current.map((entry) => entry.key === row.key ? {
                        ...entry,
                        platform: platform.data,
                        ...(isApiPlatform(platform.data) ? {} : { categoryId: "", aspects: "" }),
                      } : entry));
                    }}
                  >
                    {ListingPlatform.options.map((platform) => (
                      <option key={platform} value={platform} disabled={usedPlatforms.has(platform) && platform !== row.platform}>
                        {ListingPlatformLabel[platform]}
                      </option>
                    ))}
                  </Select>
                  <TextField
                    label="Price"
                    inputMode="decimal"
                    value={row.price}
                    disabled={row.locked}
                    onChange={(event) => {
                      setRows((current) => current.map((entry) => entry.key === row.key ? { ...entry, price: event.target.value } : entry));
                    }}
                  />
                  <TextField
                    label="Listing URL"
                    inputMode="url"
                    value={row.url}
                    disabled={row.locked}
                    onChange={(event) => {
                      setRows((current) => current.map((entry) => entry.key === row.key ? { ...entry, url: event.target.value } : entry));
                      setRowError(null);
                    }}
                  />
                  {isApiPlatform(row.platform) && (
                    <>
                      <TextField
                        label="Category ID"
                        value={row.categoryId}
                        disabled={row.locked}
                        onChange={(event) => {
                          setRows((current) => current.map((entry) => entry.key === row.key ? { ...entry, categoryId: event.target.value } : entry));
                        }}
                      />
                      <Textarea
                        label="Aspects"
                        value={row.aspects}
                        hint="One name=value pair per line."
                        disabled={row.locked}
                        onChange={(event) => {
                          setRows((current) => current.map((entry) => entry.key === row.key ? { ...entry, aspects: event.target.value } : entry));
                        }}
                      />
                    </>
                  )}
                  {row.locked && <p className="text-caption text-fg-muted">{row.status === "sold" ? "Sold" : "Waiting for takedown"}</p>}
                  {row.id !== null && isApiPlatform(row.platform) && !row.locked && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving}
                      onClick={() => {
                        setSubmitError(null);
                        setPending("save");
                        void send<Listing>(`/listings/${row.id}/publish`, { method: "POST" }).then((result) => {
                          setPending(null);
                          if (!result.ok) {
                            setSubmitError("Publish failed. Close this dialog to read the marketplace error.");
                            return;
                          }
                          onSaved("edit");
                        });
                      }}
                    >
                      Publish to {ListingPlatformLabel[row.platform]}
                    </Button>
                  )}
                </div>
              ))}
              {nextPlatform && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setRows((current) => [...current, {
                      key: `new-${current.length}`,
                      id: null,
                      platform: nextPlatform,
                      price,
                      url: "",
                      status: "draft",
                      locked: false,
                      categoryId: "",
                      aspects: "",
                    }]);
                  }}
                >
                  Add platform
                </Button>
              )}
            </div>
            {rowError && <p role="alert" className="mt-2 text-caption text-error-fg">{rowError}</p>}
            {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
          </DialogBody>
          <DialogFooter>
            {action.mode === "edit" && (
              <Button type="button" variant="outline" className="mr-auto" loading={pending === "take-down"} disabled={saving} onClick={() => void takeDown()}>
                Take down
              </Button>
            )}
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={pending === "save"} disabled={saving}>{action.mode === "list" && rows.some((row) => isListingUrl(row.url.trim())) ? "List" : "Save"}</Button>
          </DialogFooter>
        </form>
      )}
    </Dialog>
  );
};
