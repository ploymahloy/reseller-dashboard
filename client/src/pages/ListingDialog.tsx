import { useMemo, useState } from "react";

import { request } from "@/api/request";
import { Button, Dialog, DialogBody, DialogClose, DialogDescription, DialogFooter, DialogTitle, Select, TextField } from "@/components";
import { type Item } from "@server/item/item.schema";
import { type Listing, ListingPlatformLabel } from "@server/listing/listing.schema";
import { formatCost } from "@server/shared/utils";

export type ListingAction =
  | { mode: "sold"; item: Item }
  | { mode: "confirm"; item: Item; listing: Listing };

export type ListingSave = "sold" | "confirm";

const MONEY = /^\d+(\.\d{0,2})?$/;

const send = <T,>(url: string, options: { method?: string; body?: unknown }) =>
  new Promise<{ ok: true; data: T } | { ok: false; error: Error }>((resolve) => {
    request<T>(url, options).then(resolve);
  });

const listingPrice = (item: Item, listingId: string) => {
  const listing = item.listings.find((entry) => String(entry.id) === listingId);
  return listing ? listing.price.toFixed(2) : "";
};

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
  const [soldListingId, setSoldListingId] = useState<string>(() => {
    const active = item.listings.find((listing) => listing.status === "active") ?? item.listings[0];
    return active ? String(active.id) : "";
  });
  const [soldPrice, setSoldPrice] = useState(() => listingPrice(item, (() => {
    const active = item.listings.find((listing) => listing.status === "active") ?? item.listings[0];
    return active ? String(active.id) : "";
  })()));
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState<"sold" | "confirm" | null>(null);
  const saving = pending !== null;
  const title = action.mode === "confirm" ? "Confirm takedown" : "Mark sold";
  const sellable = useMemo(
    () => item.listings.filter((listing) => listing.status === "active" || listing.status === "end_pending"),
    [item.listings],
  );

  const markSold = async () => {
    if (soldListingId === "") {
      setSubmitError("Choose the platform that sold.");
      return;
    }
    if (!MONEY.test(soldPrice)) {
      setSubmitError("Enter a sale price of zero or more.");
      return;
    }
    setSubmitError(null);
    setPending("sold");
    const result = await send<Listing>(`/listings/${soldListingId}/sold`, {
      method: "POST",
      body: { sold_price: Number(soldPrice) },
    });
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
      ) : (
        <>
          <DialogBody>
            <p>The platform that sold is marked sold. Every other active listing waits until you confirm it is down.</p>
            <div className="mt-3 grid gap-3">
              <Select
                label="Sold on"
                value={soldListingId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setSoldListingId(nextId);
                  setSoldPrice(listingPrice(item, nextId));
                }}
              >
                {sellable.map((listing) => (
                  <option key={listing.id} value={listing.id}>{ListingPlatformLabel[listing.platform]}</option>
                ))}
              </Select>
              <TextField
                label="Sale price"
                inputMode="decimal"
                value={soldPrice}
                onChange={(event) => setSoldPrice(event.target.value)}
                required
              />
            </div>
            {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button loading={pending === "sold"} onClick={() => void markSold()}>Sold</Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
};
