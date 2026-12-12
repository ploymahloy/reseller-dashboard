import { useEffect, useState } from "react";

import { request } from "@/api/request";
import { Button, Dialog, DialogBody, DialogClose, DialogDescription, DialogFooter, DialogTitle, Select, Textarea, TextField } from "@/components";
import { type Item, isListingUrl } from "@server/item/item.schema";
import { type Listing, isApiPlatform, ListingPlatform, ListingPlatformLabel } from "@server/listing/listing.schema";
import { formatCost } from "@server/shared/utils";

const MONEY = /^\d+(\.\d{0,2})?$/;

export type ListingAction =
  | { mode: "list" | "edit" | "sold"; item: Item }
  | { mode: "confirm"; item: Item; listing: Listing };

export type ListingSave = "list" | "edit" | "sold" | "take-down" | "confirm";

const readPrice = (value: string) => (MONEY.test(value) ? Number(value) : undefined);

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

export const ListingDialog = ({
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
