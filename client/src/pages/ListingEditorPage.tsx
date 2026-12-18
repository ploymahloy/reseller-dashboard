import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { type LoadState } from "@/api/loadState";
import { request } from "@/api/request";
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogTitle,
  Icon,
  ItemConditionBadge,
  ItemStatusBadge,
  Select,
  SpinnerIcon,
  Textarea,
  TextField,
  useToast,
} from "@/components";
import { type Item, type ItemPage, isListingUrl } from "shared/item.schema";
import { type Listing, isApiPlatform, ListingPlatform, ListingPlatformLabel } from "shared/listing.schema";
import { formatCost } from "shared/utils";

import { ListingPhotoGallery } from "./ListingPhotoGallery";
import {
  listingDrafts,
  listingEditorMode,
  listingEditorReturnLabel,
  listingEditorReturnPath,
  listingFieldsDirty,
  listingRowBody,
  listingSaveKind,
  mergeListingDraftsAfterPublish,
  mergeListingIdentity,
  parseListingEditorId,
  publishFailureMessage,
  validateListingSave,
  type ListingDraft,
} from "./listingEditor";

const send = <T,>(url: string, options: { method?: string; body?: unknown }) =>
  new Promise<{ ok: true; data: T } | { ok: false; error: Error }>((resolve) => {
    request<T>(url, options).then(resolve);
  });

export const ListingEditorPage = () => {
  const { itemId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const parsedId = parseListingEditorId(itemId);
  const from = searchParams.get("from");
  const [loadState, setLoadState] = useState<LoadState<Item>>(
    parsedId === null ? { status: "error", error: new Error("Item not found") } : { status: "loading" },
  );
  const [price, setPrice] = useState("");
  const [rows, setRows] = useState<ListingDraft[]>([]);
  const [baselinePrice, setBaselinePrice] = useState("");
  const [baselineRows, setBaselineRows] = useState<ListingDraft[]>([]);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [publishErrors, setPublishErrors] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<"save" | "take-down" | "publish" | "retry" | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loadedId, setLoadedId] = useState(parsedId);
  const actionGeneration = useRef(0);
  if (loadedId !== parsedId) {
    actionGeneration.current += 1;
    setLoadedId(parsedId);
    setLoadState(parsedId === null ? { status: "error", error: new Error("Item not found") } : { status: "loading" });
    setPrice("");
    setRows([]);
    setBaselinePrice("");
    setBaselineRows([]);
    setPriceError(null);
    setRowError(null);
    setSubmitError(null);
    setPublishErrors({});
    setPending(null);
    setLeaveOpen(false);
  }
  const saving = pending !== null;
  const item = loadState.status === "ready" ? loadState.data : null;
  const returnPath = listingEditorReturnPath(from, item?.status ?? null);
  const returnLabel = listingEditorReturnLabel(returnPath);

  const applyItem = (next: Item) => {
    const drafts = listingDrafts(next);
    const nextPrice = next.list_price === null ? "" : next.list_price.toFixed(2);
    setLoadState({ status: "ready", data: next });
    setPrice(nextPrice);
    setRows(drafts);
    setBaselinePrice(nextPrice);
    setBaselineRows(drafts);
    setPriceError(null);
    setRowError(null);
    setPublishErrors({});
  };

  const applyListingSnapshot = (next: Item, requestRows: ListingDraft[]) => {
    setLoadState({ status: "ready", data: next });
    setRows((current) => mergeListingDraftsAfterPublish(current, next.listings, baselineRows, requestRows));
  };

  useEffect(() => {
    const generation = actionGeneration.current;
    if (parsedId === null) {
      setLoadState({ status: "error", error: new Error("Item not found") });
      return () => {
        actionGeneration.current += 1;
      };
    }
    setLeaveOpen(false);
    setLoadState({ status: "loading" });
    const abort = request<ItemPage>(`/items?id=${parsedId}`).then((result) => {
      if (actionGeneration.current !== generation) return;
      if (!result.ok) {
        setLoadState({ status: "error", error: result.error });
        return;
      }
      const next = result.data.items[0] ?? null;
      if (!next) {
        setLoadState({ status: "error", error: new Error("Item not found") });
        return;
      }
      applyItem(next);
    });
    return () => {
      abort();
      actionGeneration.current += 1;
    };
  }, [parsedId, revision]);

  const dirty = listingFieldsDirty(baselinePrice, baselineRows, price, rows);
  const requestLeave = () => {
    if (!dirty) {
      navigate(returnPath);
      return;
    }
    setLeaveOpen(true);
  };

  const leaveEditor = () => {
    actionGeneration.current += 1;
    navigate(returnPath);
  };

  const fetchItem = async (generation: number) => {
    if (parsedId === null) return null;
    const result = await send<ItemPage>(`/items?id=${parsedId}`, {});
    if (actionGeneration.current !== generation) return undefined;
    if (!result.ok) return null;
    return result.data.items[0] ?? null;
  };

  const refreshItem = async (generation: number, keepDrafts: boolean, requestRows: ListingDraft[]) => {
    const next = await fetchItem(generation);
    if (next === undefined) return undefined;
    if (next === null) return null;
    if (keepDrafts) applyListingSnapshot(next, requestRows);
    else applyItem(next);
    return next;
  };

  const saveRows = async () => {
    if (!item) return;
    const generation = actionGeneration.current;
    const mode = listingEditorMode(item);
    if (mode === "blocked") return;
    const checked = validateListingSave(price, rows);
    setPriceError(checked.ok ? null : checked.priceError);
    setRowError(checked.ok ? null : checked.rowError);
    if (!checked.ok) return;

    setSubmitError(null);
    setPending("save");
    const priced = await send<Item>(`/items/${item.id}`, { method: "PATCH", body: { list_price: checked.parsed } });
    if (actionGeneration.current !== generation) return;
    if (!priced.ok) {
      setPending(null);
      setSubmitError("Could not save this listing. Please try again.");
      return;
    }

    const written: Listing[] = [];
    for (const row of rows) {
      if (row.locked) continue;
      const original = item.listings.find((listing) => listing.id === row.id);
      const body = listingRowBody(row, checked.parsed, original);
      const result = row.id === null
        ? await send<Listing>(`/items/${item.id}/listings`, { method: "POST", body })
        : await send<Listing>(`/listings/${row.id}`, { method: "PATCH", body });
      if (actionGeneration.current !== generation) return;
      if (!result.ok) {
        setLeaveOpen(false);
        const next = await fetchItem(generation);
        if (next === undefined) return;
        if (next) {
          setLoadState({ status: "ready", data: next });
          setRows((current) => mergeListingIdentity(current, next.listings));
        } else {
          setRows((current) => mergeListingIdentity(current, written));
        }
        setPending(null);
        setSubmitError(result.error.message === "HTTP 409"
          ? "This item already has a listing on that platform."
          : "Could not save this listing. Please try again.");
        return;
      }
      written.push(result.data);
    }

    if (actionGeneration.current !== generation) return;
    const kind = listingSaveKind(mode, rows);
    setPending(null);
    if (kind === "list") {
      showToast({ variant: "success", title: "Item listed", body: "The platform listings are active." });
      navigate("/queue");
      return;
    }
    showToast({ variant: "success", title: "Listing updated", body: "The listing details are saved." });
    setLeaveOpen(false);
    setRevision((current) => current + 1);
  };

  const takeDown = async () => {
    if (!item) return;
    const generation = actionGeneration.current;
    const active = item.listings.filter((listing) => listing.status === "active");
    setSubmitError(null);
    setPending("take-down");
    for (const listing of active) {
      const result = await send<Listing>(`/listings/${listing.id}/end`, { method: "POST" });
      if (actionGeneration.current !== generation) return;
      if (!result.ok) {
        const next = await fetchItem(generation);
        if (next === undefined) return;
        if (next) {
          setLoadState({ status: "ready", data: next });
          setRows((current) => mergeListingIdentity(current, next.listings));
        }
        setPending(null);
        setSubmitError("Could not take down this listing. Please try again.");
        return;
      }
    }
    if (actionGeneration.current !== generation) return;
    setPending(null);
    showToast({ variant: "success", title: "Listing taken down", body: "The item is back on Queue." });
    navigate("/queue");
  };

  const publishRow = async (row: ListingDraft) => {
    if (row.id === null) return;
    const generation = actionGeneration.current;
    const keepDrafts = listingFieldsDirty(baselinePrice, baselineRows, price, rows);
    const requestRows = rows;
    const rowId = row.id;
    setSubmitError(null);
    setPending("publish");
    const result = await send<Listing>(`/listings/${rowId}/publish`, { method: "POST" });
    if (actionGeneration.current !== generation) return;
    const next = await refreshItem(generation, keepDrafts, requestRows);
    if (actionGeneration.current !== generation) return;
    setPending(null);
    if (result.ok) {
      setPublishErrors((current) => {
        const copy = { ...current };
        delete copy[rowId];
        return copy;
      });
      return;
    }
    const failed = next?.listings.find((listing) => listing.id === rowId);
    setPublishErrors((current) => ({
      ...current,
      [rowId]: publishFailureMessage(failed?.last_error),
    }));
  };

  const retryListing = async (listing: Listing) => {
    const generation = actionGeneration.current;
    const keepDrafts = listingFieldsDirty(baselinePrice, baselineRows, price, rows);
    const requestRows = rows;
    setSubmitError(null);
    setPending("retry");
    const result = await send<Listing>(`/listings/${listing.id}/retry`, { method: "POST" });
    if (actionGeneration.current !== generation) return;
    if (!result.ok) {
      showToast({ variant: "error", title: "Retry failed", body: "The marketplace did not accept this listing." });
      await refreshItem(generation, keepDrafts, requestRows);
      if (actionGeneration.current !== generation) return;
      setPending(null);
      return;
    }
    await refreshItem(generation, keepDrafts, requestRows);
    if (actionGeneration.current !== generation) return;
    setPending(null);
    showToast({ variant: "success", title: "Listing retried", body: `${ListingPlatformLabel[listing.platform]} was submitted again.` });
  };

  if (loadState.status === "loading") {
    return (
      <div className="flex min-h-40 items-center justify-center">
        <Icon size="xl">
          <SpinnerIcon />
        </Icon>
        <span className="sr-only">Loading</span>
      </div>
    );
  }

  if (loadState.status === "error" || !item) {
    return (
      <div className="grid gap-3 rounded-lg bg-surface p-4">
        <p>{loadState.status === "error" ? loadState.error.message : "Item not found"}</p>
        <div>
          <Button variant="outline" onClick={() => navigate(returnPath)}>{returnLabel}</Button>
        </div>
      </div>
    );
  }

  const mode = listingEditorMode(item);
  const usedPlatforms = new Set(rows.map((row) => row.platform));
  const nextPlatform = ListingPlatform.options.find((platform) => !usedPlatforms.has(platform));
  const primaryLabel = mode === "list" && rows.some((row) => isListingUrl(row.url.trim())) ? "List" : "Save";

  return (
    <>
      <form
        className="grid gap-4 rounded-lg bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void saveRows();
        }}
      >
        <div className="grid gap-2">
          <button type="button" className="justify-self-start text-body text-fg-muted disabled:cursor-not-allowed disabled:opacity-50" disabled={saving} onClick={requestLeave}>
            {returnLabel}
          </button>
          <h1 className="m-0 text-heading">{item.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <ItemStatusBadge status={item.status} />
            <ItemConditionBadge condition={item.condition} />
            <span className="tabular-nums text-body">Cost {formatCost(item.allocated_cost)}</span>
          </div>
        </div>
        {mode === "blocked" ? (
          <p>This item is not ready to list or edit.</p>
        ) : (
          <>
            <p className="m-0 text-caption text-fg-muted">Photos save as you add them. Listing details save with Save.</p>
            <ListingPhotoGallery itemId={item.id} disabled={saving} />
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
            {rows.map((row) => {
              const savedListing = row.id === null ? undefined : item.listings.find((listing) => listing.id === row.id);
              const listingError = savedListing?.last_error ? savedListing.last_error : null;
              const cardError = row.id !== null ? (publishErrors[row.id] ?? listingError) : null;
              return (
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
                    loading={pending === "publish"}
                    onClick={() => void publishRow(row)}
                  >
                    Publish to {ListingPlatformLabel[row.platform]}
                  </Button>
                )}
                {savedListing?.last_error && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    loading={pending === "retry"}
                    onClick={() => void retryListing(savedListing)}
                  >
                    Retry {ListingPlatformLabel[savedListing.platform]}
                  </Button>
                )}
                {cardError && (
                  <p role="alert" className="text-caption text-error-fg">{cardError}</p>
                )}
              </div>
              );
            })}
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
            {rowError && <p role="alert" className="text-caption text-error-fg">{rowError}</p>}
            {submitError && <p role="alert" className="text-caption text-error-fg">{submitError}</p>}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {mode === "edit" && (
                <Button type="button" variant="outline" className="mr-auto" loading={pending === "take-down"} disabled={saving} onClick={() => void takeDown()}>
                  Take down
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={requestLeave} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={pending === "save"} disabled={saving}>{primaryLabel}</Button>
            </div>
          </>
        )}
      </form>
      {leaveOpen && (
        <Dialog open onClose={() => setLeaveOpen(false)}>
          <div className="p-4">
            <DialogTitle>Unsaved listing details</DialogTitle>
          </div>
          <DialogBody>
            <p>Leave without saving listing details?</p>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)}>Stay</Button>
            <Button onClick={leaveEditor}>Leave</Button>
          </DialogFooter>
        </Dialog>
      )}
    </>
  );
};
