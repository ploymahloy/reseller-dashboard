import { type JSX, type ReactNode, useCallback, useEffect, useId, useMemo, useState } from "react";

import { request } from "@/api/request";
import { type Acquisition, type AcquisitionPage } from "@server/acquisition/acquisition.schema";
import {
  type BatchUpdateItemEntry,
  type BatchUpdateItemsResponse,
  type Item,
  type ItemPage,
  ItemCondition,
  ItemConditionLabel,
  ItemStatus,
  ItemStatusLabel,
  isListingUrl,
} from "@server/item/item.schema";
import {
  Button,
  ChevronDownIcon,
  Dialog,
  DialogBody,
  DialogClose,
  DialogTitle,
  FieldError,
  FileIcon,
  Icon,
  ItemConditionBadge,
  ItemStatusBadge,
  Pagination,
  PlusIcon,
  SpinnerIcon,
  Table,
  useToast,
  type Column,
  type TableFilter,
  type TableSort,
} from "@/components";
import { controlClass } from "@/components/styles";
import { useDebouncedValue } from "@/hooks";
import { cx } from "@/utils/cx";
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

type ItemsCacheEntry =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: Item[] };

type ItemsCache = Record<number, ItemsCacheEntry>;

type ItemDraft = {
  name: string;
  sku: string;
  allocated_cost: string;
  condition: ItemCondition;
  status: ItemStatus;
  list_price: string;
  listing_url: string;
};

type ItemDraftErrors = Partial<Record<keyof ItemDraft, string>>;

type ItemFieldId = keyof ItemDraft;

type ItemField = {
  id: ItemFieldId;
  header: string;
  align?: "left" | "right";
  width?: string;
};

const MONEY = /^\d+(\.\d{0,2})?$/;

const itemFields: ItemField[] = [
  { id: "name", header: "Name", width: "200px" },
  { id: "sku", header: "SKU", width: "180px" },
  { id: "allocated_cost", header: "Cost", align: "right", width: "110px" },
  { id: "condition", header: "Condition", width: "150px" },
  { id: "status", header: "Status", width: "170px" },
  { id: "list_price", header: "List price", align: "right", width: "110px" },
  { id: "listing_url", header: "Listing URL", width: "200px" },
];

const toDraft = (item: Item): ItemDraft => ({
  name: item.name,
  sku: item.sku,
  allocated_cost: item.allocated_cost.toFixed(2),
  condition: item.condition,
  status: item.status,
  list_price: item.list_price === null ? "" : item.list_price.toFixed(2),
  listing_url: item.listing_url,
});

const emptyCreateDraft = (): ItemDraft => ({
  name: "",
  sku: "",
  allocated_cost: "",
  condition: "new",
  status: "purchased",
  list_price: "",
  listing_url: "",
});

const readMoney = (value: string): number | undefined =>
  MONEY.test(value) ? Number(value) : undefined;

const draftToCreateBody = (acquisitionId: number, draft: ItemDraft) => {
  const allocatedCost = readMoney(draft.allocated_cost);
  if (allocatedCost === undefined) return null;

  return {
    acquisition_id: acquisitionId,
    name: draft.name.trim(),
    sku: draft.sku.trim(),
    condition: draft.condition,
    allocated_cost: allocatedCost,
    status: draft.status,
  };
};

const validateDraft = (draft: ItemDraft): ItemDraftErrors => {
  const errors: ItemDraftErrors = {};
  if (draft.name.trim() === "") errors.name = "Name is required.";
  if (draft.sku.trim() === "") errors.sku = "SKU is required.";
  if (readMoney(draft.allocated_cost) === undefined) {
    errors.allocated_cost = "Enter a cost of zero or more.";
  }

  if (draft.list_price !== "" && readMoney(draft.list_price) === undefined) {
    errors.list_price = "Enter a list price of zero or more.";
  }

  const url = draft.listing_url.trim();
  if (url !== "" && !isListingUrl(url)) {
    errors.listing_url = "Enter an http or https listing URL.";
  }

  if (draft.status === "listed") {
    if (draft.list_price === "" || readMoney(draft.list_price) === undefined) {
      errors.list_price = "Listed items require a list price.";
    }

    if (!isListingUrl(url)) {
      errors.listing_url = "Listed items require a listing URL.";
    }
  }

  return errors;
};

const draftToPatch = (item: Item, draft: ItemDraft): BatchUpdateItemEntry | null => {
  const name = draft.name.trim();
  const sku = draft.sku.trim();
  const allocatedCost = readMoney(draft.allocated_cost);
  const listPrice = draft.list_price === "" ? null : readMoney(draft.list_price);
  if (allocatedCost === undefined || (draft.list_price !== "" && listPrice === undefined)) return null;

  const listingUrl = draft.listing_url.trim();
  const patch: BatchUpdateItemEntry = { id: item.id };
  let changed = false;

  if (name !== item.name) {
    patch.name = name;
    changed = true;
  }

  if (sku !== item.sku) {
    patch.sku = sku;
    changed = true;
  }

  if (allocatedCost !== item.allocated_cost) {
    patch.allocated_cost = allocatedCost;
    changed = true;
  }

  if (draft.condition !== item.condition) {
    patch.condition = draft.condition;
    changed = true;
  }

  if (draft.status !== item.status) {
    patch.status = draft.status;
    changed = true;
  }

  if (listPrice !== item.list_price) {
    patch.list_price = listPrice;
    changed = true;
  }

  if (listingUrl !== item.listing_url) {
    patch.listing_url = listingUrl;
    changed = true;
  }

  if (!changed) return null;

  if (draft.status === "listed") {
    patch.status = "listed";
    patch.list_price = listPrice;
    patch.listing_url = listingUrl;
  }

  return patch;
};

const readOnlyCell = (item: Item, fieldId: ItemFieldId): ReactNode => {
  switch (fieldId) {
    case "name":
      return item.name;
    case "sku":
      return item.sku;
    case "allocated_cost":
      return formatCost(item.allocated_cost);
    case "condition":
      return <ItemConditionBadge condition={item.condition} />;
    case "status":
      return <ItemStatusBadge status={item.status} />;
    case "list_price":
      return item.list_price === null ? "" : formatCost(item.list_price);
    case "listing_url":
      return item.listing_url;
  }
};

const CompactInput = ({
  label,
  itemName,
  value,
  error,
  disabled,
  align,
  inputMode,
  onChange,
}: {
  label: string;
  itemName: string;
  value: string;
  error?: string;
  disabled?: boolean;
  align?: "left" | "right";
  inputMode?: "decimal" | "url" | "text";
  onChange: (value: string) => void;
}) => {
  const errorId = useId();

  return (
    <div className="grid min-w-0 gap-1">
      <input
        aria-label={`${label} for ${itemName}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        disabled={disabled}
        inputMode={inputMode}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cx(controlClass, "h-9 px-2", align === "right" && "text-right tabular-nums")}
      />
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
};

const CompactSelect = ({
  label,
  itemName,
  value,
  error,
  disabled,
  options,
  onChange,
}: {
  label: string;
  itemName: string;
  value: string;
  error?: string;
  disabled?: boolean;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) => {
  const errorId = useId();

  return (
    <div className="grid min-w-0 gap-1">
      <div className="relative min-w-0">
        <select
          aria-label={`${label} for ${itemName}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cx(controlClass, "peer h-9 appearance-none px-2 pr-8")}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <Icon
          size="sm"
          className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-fg-muted peer-aria-invalid:text-error-fg peer-disabled:text-neutral-400"
        >
          <ChevronDownIcon />
        </Icon>
      </div>
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
};

const conditionOptions = ItemCondition.options.map((value) => ({
  value,
  label: ItemConditionLabel[value],
}));

const statusOptions = ItemStatus.options.map((value) => ({
  value,
  label: ItemStatusLabel[value],
}));

const AcquisitionItemsPanel = ({
  acquisitionId,
  cache,
  onCacheUpdate,
  onItemsSaved,
  onItemCreated,
}: {
  acquisitionId: number;
  cache: ItemsCache;
  onCacheUpdate: (acquisitionId: number, entry: ItemsCacheEntry) => void;
  onItemsSaved: (acquisitionId: number, items: Item[]) => void;
  onItemCreated: (acquisitionId: number, item: Item) => void;
}) => {
  const { showToast } = useToast();
  const entry = cache[acquisitionId];
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, ItemDraft>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addDraft, setAddDraft] = useState<ItemDraft>(emptyCreateDraft);
  const [addSaving, setAddSaving] = useState(false);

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

  const panelClassName =
    "mx-2 min-w-0 max-w-full overflow-x-auto rounded-md border border-border bg-canvas px-3 py-2 group-data-[layout=table]:ml-6 group-data-[layout=table]:px-0 group-data-[layout=table]:py-0";

  const items = entry?.status === "ready" ? entry.items : [];

  const draftErrors = useMemo(() => {
    if (!editing) return {} as Record<number, ItemDraftErrors>;
    return Object.fromEntries(
      items.map((item) => {
        const draft = drafts[item.id];
        return [item.id, draft ? validateDraft(draft) : {}];
      }),
    ) as Record<number, ItemDraftErrors>;
  }, [editing, items, drafts]);

  const hasDraftErrors = useMemo(
    () => Object.values(draftErrors).some((errors) => Object.keys(errors).length > 0),
    [draftErrors],
  );

  const addDraftErrors = useMemo(
    () => (adding ? validateDraft(addDraft) : {}),
    [adding, addDraft],
  );

  const hasAddDraftErrors = Object.keys(addDraftErrors).length > 0;

  const startEdit = () => {
    setDrafts(Object.fromEntries(items.map((item) => [item.id, toDraft(item)])));
    setSubmitError(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setDrafts({});
    setSubmitError(null);
  };

  const startAdd = () => {
    setAddDraft(emptyCreateDraft());
    setAdding(true);
  };

  const cancelAdd = () => {
    setAdding(false);
    setAddDraft(emptyCreateDraft());
  };

  const patchDraft = (itemId: number, patch: Partial<ItemDraft>) => {
    setDrafts((current) => {
      const draft = current[itemId];
      if (!draft) return current;
      return { ...current, [itemId]: { ...draft, ...patch } };
    });
    setSubmitError(null);
  };

  const patchAddDraft = (patch: Partial<ItemDraft>) => {
    setAddDraft((current) => ({ ...current, ...patch }));
  };

  const save = () => {
    if (hasDraftErrors) return;

    const patches: BatchUpdateItemEntry[] = [];
    for (const item of items) {
      const draft = drafts[item.id];
      if (!draft) continue;
      const patch = draftToPatch(item, draft);
      if (patch) patches.push(patch);
    }

    if (patches.length === 0) {
      cancelEdit();
      return;
    }

    setSaving(true);
    setSubmitError(null);
    request<BatchUpdateItemsResponse>("/items", { method: "PATCH", body: { items: patches } }).then((result) => {
      setSaving(false);
      if (!result.ok) {
        showToast({ variant: "error", title: "Items not saved", body: "Could not update these items. Please try again." });
        return;
      }
      onItemsSaved(acquisitionId, result.data.items);
      setEditing(false);
      setDrafts({});
      showToast({
        variant: "success",
        title: "Items updated",
        body: patches.length === 1 ? "1 item saved." : `${patches.length} items saved.`,
      });
    });
  };

  const saveAdd = () => {
    if (hasAddDraftErrors) return;

    const body = draftToCreateBody(acquisitionId, addDraft);
    if (!body) return;

    setAddSaving(true);
    request<Item>("/items", { method: "POST", body }).then((result) => {
      setAddSaving(false);
      if (!result.ok) {
        showToast({ variant: "error", title: "Item not added", body: "Could not create this item. Please try again." });
        return;
      }
      onItemCreated(acquisitionId, result.data);
      setAdding(false);
      setAddDraft(emptyCreateDraft());
      showToast({
        variant: "success",
        title: "Item added",
        body: `${result.data.name} was added to this acquisition.`,
      });
    });
  };

  if (!entry || entry.status === "loading") {
    return (
      <div className={cx(panelClassName, "flex items-center justify-center gap-2 py-4 text-fg-muted")}>
        <Icon size="xl">
          <SpinnerIcon />
        </Icon>
        <span className="sr-only">Loading inventory</span>
      </div>
    );
  }

  if (entry.status === "error") {
    return (
      <p className={cx(panelClassName, "text-body text-fg-muted")}>Could not load inventory items.</p>
    );
  }

  const renderDraftControl = (
    draft: ItemDraft,
    field: ItemField,
    itemName: string,
    errors: ItemDraftErrors,
    disabled: boolean,
    onPatch: (patch: Partial<ItemDraft>) => void,
  ) => {
    const error = errors[field.id];

    switch (field.id) {
      case "name":
      case "sku":
        return (
          <CompactInput
            label={field.header}
            itemName={itemName}
            value={draft[field.id]}
            error={error}
            disabled={disabled}
            onChange={(value) => onPatch({ [field.id]: value })}
          />
        );
      case "allocated_cost":
      case "list_price":
        return (
          <CompactInput
            label={field.header}
            itemName={itemName}
            value={draft[field.id]}
            error={error}
            disabled={disabled}
            align="right"
            inputMode="decimal"
            onChange={(value) => onPatch({ [field.id]: value })}
          />
        );
      case "listing_url":
        return (
          <CompactInput
            label={field.header}
            itemName={itemName}
            value={draft.listing_url}
            error={error}
            disabled={disabled}
            inputMode="url"
            onChange={(value) => onPatch({ listing_url: value })}
          />
        );
      case "condition":
        return (
          <CompactSelect
            label={field.header}
            itemName={itemName}
            value={draft.condition}
            error={error}
            disabled={disabled}
            options={conditionOptions}
            onChange={(value) => {
              if (!ItemCondition.options.includes(value as ItemCondition)) return;
              onPatch({ condition: value as ItemCondition });
            }}
          />
        );
      case "status":
        return (
          <CompactSelect
            label={field.header}
            itemName={itemName}
            value={draft.status}
            error={error}
            disabled={disabled}
            options={statusOptions}
            onChange={(value) => {
              if (!ItemStatus.options.includes(value as ItemStatus)) return;
              onPatch({ status: value as ItemStatus });
            }}
          />
        );
    }
  };

  const renderEditControl = (item: Item, field: ItemField) => {
    const draft = drafts[item.id];
    if (!draft) return null;
    return renderDraftControl(
      draft,
      field,
      item.name,
      draftErrors[item.id] ?? {},
      saving,
      (patch) => patchDraft(item.id, patch),
    );
  };

  const renderAddControl = (field: ItemField) => {
    if (field.id === "list_price" || field.id === "listing_url") {
      return null;
    }

    if (field.id === "status") {
      return (
        <CompactSelect
          label={field.header}
          itemName="new item"
          value={addDraft.status}
          error={addDraftErrors.status}
          disabled={addSaving}
          options={statusOptions.filter((option) => option.value !== "listed")}
          onChange={(value) => {
            if (!ItemStatus.options.includes(value as ItemStatus) || value === "listed") return;
            patchAddDraft({ status: value as ItemStatus });
          }}
        />
      );
    }

    return renderDraftControl(
      addDraft,
      field,
      "new item",
      addDraftErrors,
      addSaving,
      patchAddDraft,
    );
  };

  const renderItemCell = (content: ReactNode, field: ItemField, interactive: boolean) => (
    <td
      key={field.id}
      className={cx(
        "flex min-w-0 items-baseline justify-between gap-3 py-2",
        "group-data-[layout=table]:table-cell group-data-[layout=table]:px-4 group-data-[layout=table]:py-2",
        field.align === "right"
          ? "group-data-[layout=table]:text-right group-data-[layout=table]:tabular-nums"
          : "group-data-[layout=table]:text-left",
      )}
    >
      <span
        aria-hidden="true"
        className="shrink-0 text-label text-fg-muted group-data-[layout=table]:hidden"
      >
        {field.header}
      </span>
      <span
        className={cx(
          "min-w-0 wrap-break-word group-data-[layout=table]:overflow-hidden group-data-[layout=table]:text-ellipsis group-data-[layout=table]:whitespace-nowrap",
          interactive ? "flex-1" : undefined,
          field.align === "right" ? "text-right tabular-nums" : "text-left",
        )}
      >
        {content}
      </span>
    </td>
  );

  return (
    <div className={panelClassName}>
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2 group-data-[layout=table]:px-4 group-data-[layout=table]:pt-2">
        {adding ? (
          <>
            <Button variant="ghost" onClick={cancelAdd} disabled={addSaving}>Cancel</Button>
            <Button onClick={saveAdd} loading={addSaving} disabled={addSaving || hasAddDraftErrors}>
              Save item
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={startAdd} disabled={addSaving}>
            <Icon size="sm"><PlusIcon /></Icon>
            Item
          </Button>
        )}
        {editing ? (
          <>
            <Button variant="ghost" onClick={cancelEdit} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={saving || hasDraftErrors || items.length === 0}>
              Save
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={startEdit} disabled={items.length === 0}>
            Edit
          </Button>
        )}
      </div>
      {submitError && (
        <p role="alert" className="mb-2 text-caption text-error-fg group-data-[layout=table]:px-4">
          {submitError}
        </p>
      )}
      {items.length === 0 && !adding ? (
        <p className="text-fg-muted group-data-[layout=table]:px-4 group-data-[layout=table]:pb-2">
          No items in this acquisition.
        </p>
      ) : (
        <div className="w-full min-w-0 overflow-x-auto">
          <table className="block w-full font-sans text-body text-fg group-data-[layout=table]:table group-data-[layout=table]:w-max group-data-[layout=table]:min-w-full group-data-[layout=table]:border-collapse">
            <caption className="sr-only">Items</caption>
            <colgroup className="hidden group-data-[layout=table]:table-column-group">
              {itemFields.map((field) => (
                <col key={field.id} style={{ width: field.width, minWidth: field.width }} />
              ))}
            </colgroup>
            <thead className="block group-data-[layout=table]:table-header-group">
              <tr className="sr-only border-b border-border text-label text-fg-muted group-data-[layout=table]:not-sr-only group-data-[layout=table]:table-row">
                {itemFields.map((field) => (
                  <th
                    key={field.id}
                    scope="col"
                    className={cx(
                      "px-4 py-2 whitespace-nowrap",
                      field.align === "right" ? "text-right" : "text-left",
                    )}
                  >
                    {field.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block group-data-[layout=table]:table-row-group">
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="block border-b border-border py-1 last:border-b-0 group-data-[layout=table]:table-row group-data-[layout=table]:py-0"
                >
                  {itemFields.map((field) =>
                    renderItemCell(
                      editing ? renderEditControl(item, field) : readOnlyCell(item, field.id),
                      field,
                      editing,
                    ),
                  )}
                </tr>
              ))}
              {adding ? (
                <tr className="block border-b border-border py-1 last:border-b-0 group-data-[layout=table]:table-row group-data-[layout=table]:py-0">
                  {itemFields.map((field) =>
                    renderItemCell(renderAddControl(field), field, true),
                  )}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const AcquisitionsPage = () => {
  // Data state
  const [data, setData] = useState<Acquisition[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [selectedManifest, setSelectedManifest] = useState<string | null>(null);
  const [highestPurchasePrice, setHighestPurchasePrice] = useState(0);
  const [highestFreightCost, setHighestFreightCost] = useState(0);
  const [itemsCache, setItemsCache] = useState<ItemsCache>({});
  const [expandedRowKeys, setExpandedRowKeys] = useState<Array<string | number>>([]);

  // Request states
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [sort, setSort] = useState<TableSort | undefined>(undefined);
  const [filters, setFilters] = useState<TableFilter[]>([]);
  const debouncedSort = useDebouncedValue(sort);
  const debouncedFilters = useDebouncedValue(filters);

  useEffect(() => {
    const params = new URLSearchParams({
      page: page.toString(),
      page_size: pageSize.toString()
    });

    if (debouncedSort) {
      params.set("sort", debouncedSort.columnId);
      params.set("order", debouncedSort.order);
    }

    for (const filter of debouncedFilters) {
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
  }, [page, pageSize, debouncedSort, debouncedFilters]);

  const updateItemsCache = useCallback((acquisitionId: number, entry: ItemsCacheEntry) => {
    setItemsCache((current) => ({ ...current, [acquisitionId]: entry }));
  }, []);

  const replaceCachedItems = useCallback((acquisitionId: number, updated: Item[]) => {
    setItemsCache((current) => {
      const entry = current[acquisitionId];
      if (entry?.status !== "ready") return current;
      const byId = new Map(updated.map((item) => [item.id, item]));
      return {
        ...current,
        [acquisitionId]: {
          status: "ready",
          items: entry.items.map((item) => byId.get(item.id) ?? item),
        },
      };
    });
  }, []);

  const appendCachedItem = useCallback((acquisitionId: number, item: Item) => {
    setItemsCache((current) => {
      const entry = current[acquisitionId];
      if (entry?.status === "ready") {
        return {
          ...current,
          [acquisitionId]: {
            status: "ready",
            items: [...entry.items, item],
          },
        };
      }

      return {
        ...current,
        [acquisitionId]: { status: "ready", items: [item] },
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
        ? <span>An error occurred while loading the acquisitions. Please refresh the page.</span>
        : <span>{filters.length > 0 ? "No acquisitions match these filters" : "No acquisitions"}</span>;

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
        <Dialog open onClose={() => setSelectedManifest(null)} className="w-[min(100%-2rem,40rem)]!">
          <div className="flex items-start gap-3 p-4">
            <DialogTitle className="min-w-0 flex-1">Manifest</DialogTitle>
            <DialogClose />
          </div>
          <DialogBody>
            <pre className="overflow-x-auto break-all whitespace-pre-wrap font-mono text-body-sm">{selectedManifest}</pre>
          </DialogBody>
        </Dialog>
      )}
      <div className="rounded-lg bg-surface p-4">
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
              onItemsSaved={replaceCachedItems}
              onItemCreated={appendCachedItem}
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
