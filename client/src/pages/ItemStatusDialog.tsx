import { useState } from "react";

import { request } from "@/api/request";
import {
  type Item,
  ItemStatus,
  ItemStatusLabel,
  isListingUrl,
} from "@server/item/item.schema";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Select,
  TextField,
} from "@/components";
import { formatCost } from "@server/shared/utils";

const MONEY = /^\d+(\.\d{0,2})?$/;

const readPrice = (value: string) => (MONEY.test(value) ? Number(value) : undefined);

export const ItemStatusDialog = ({
  item,
  onClose,
  onSaved,
}: {
  item: Item;
  onClose: () => void;
  onSaved: (item: Item) => void;
}) => {
  const [status, setStatus] = useState<ItemStatus>(item.status);
  const [price, setPrice] = useState(item.list_price === null ? "" : item.list_price.toFixed(2));
  const [listingUrl, setListingUrl] = useState(item.listing_url);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const listingRequired = status === "listed";
  const unchanged = status === item.status && !listingRequired;
  const saveDisabled = unchanged || saving;

  const submit = () => {
    if (status === item.status && !listingRequired) return;

    let body: { status: ItemStatus; list_price?: number; listing_url?: string } = { status };

    if (listingRequired) {
      const parsed = readPrice(price);
      const url = listingUrl.trim();
      const priceInvalid = parsed === undefined;
      const urlInvalid = !isListingUrl(url);
      setPriceError(priceInvalid ? "Enter a list price of zero or more." : null);
      setUrlError(urlInvalid ? "Enter an http or https listing URL." : null);
      if (priceInvalid || urlInvalid || parsed === undefined) return;
      body = { status: "listed", list_price: parsed, listing_url: url };
    } else {
      setPriceError(null);
      setUrlError(null);
    }

    setSubmitError(null);
    setSaving(true);
    request<Item>(`/items/${item.id}`, { method: "PATCH", body }).then((result) => {
      setSaving(false);
      if (!result.ok) {
        setSubmitError("Could not update this item. Please try again.");
        return;
      }
      onSaved(result.data);
    });
  };

  return (
    <Dialog open onClose={onClose}>
      <div className="flex items-start gap-3 p-4">
        <div className="grid min-w-0 flex-1 gap-1">
          <DialogTitle>Update status</DialogTitle>
          <DialogDescription>
            {item.name}. Allocated cost {formatCost(item.allocated_cost)}.
          </DialogDescription>
        </div>
        <DialogClose />
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <DialogBody>
          <div className="grid gap-3">
            <Select
              label="Status"
              required
              value={status}
              onChange={(event) => {
                const next = event.target.value;
                if (!ItemStatus.options.includes(next as ItemStatus)) return;
                setStatus(next as ItemStatus);
                setSubmitError(null);
              }}
            >
              {ItemStatus.options.map((value) => (
                <option key={value} value={value}>{ItemStatusLabel[value]}</option>
              ))}
            </Select>
            {listingRequired && (
              <>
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
              </>
            )}
          </div>
          {submitError && <p role="alert" className="mt-2 text-caption text-error-fg">{submitError}</p>}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} disabled={saveDisabled}>Save</Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
