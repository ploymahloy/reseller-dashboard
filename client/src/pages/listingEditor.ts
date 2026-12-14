import { type Item, isListingUrl } from "@server/item/item.schema";
import { type Listing, isApiPlatform, type ListingPlatform } from "@server/listing/listing.schema";

const MONEY = /^\d+(\.\d{0,2})?$/;

export type ListingDraft = {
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

export const parseListingEditorId = (value: string | undefined): number | null => {
  if (value === undefined || !/^[1-9]\d*$/.test(value)) return null;
  return Number(value);
};

export const listingEditorMode = (item: Pick<Item, "status" | "listings">): "list" | "edit" | "blocked" => {
  if (item.status === "listed") return "edit";
  if (item.status === "ready_to_list" && !item.listings.some((listing) => listing.status === "end_pending")) {
    return "list";
  }
  return "blocked";
};

export const listingEditorHref = (itemId: number, from: "queue" | "listings"): string =>
  `/listings/${itemId}?from=${from}`;

export const listingEditorReturnPath = (
  from: string | null,
  itemStatus: Item["status"] | null,
): "/queue" | "/listings" => {
  if (from === "queue") return "/queue";
  if (from === "listings") return "/listings";
  return itemStatus === "listed" ? "/listings" : "/queue";
};

export const listingEditorReturnLabel = (path: "/queue" | "/listings"): "Back to Queue" | "Back to Listings" =>
  path === "/queue" ? "Back to Queue" : "Back to Listings";

export const listingLocked = (status: Listing["status"]) => status === "sold" || status === "end_pending";

const listingCategoryId = (listing: Listing) => listing.category_id ?? "";

const listingAspects = (listing: Listing) =>
  listing.details.aspects.map((aspect) => `${aspect.name}=${aspect.value}`).join("\n");

const matchingListing = (row: ListingDraft, listings: Listing[]) =>
  (row.id !== null ? listings.find((listing) => listing.id === row.id) : undefined)
    ?? listings.find((listing) => listing.platform === row.platform);

const matchingDraft = (row: ListingDraft, rows: ListingDraft[]) =>
  rows.find((entry) => entry.key === row.key)
    ?? (row.id !== null ? rows.find((entry) => entry.id === row.id) : undefined)
    ?? rows.find((entry) => entry.platform === row.platform);

export const listingDrafts = (item: Item): ListingDraft[] => {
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
    locked: listingLocked(listing.status),
    categoryId: listingCategoryId(listing),
    aspects: listingAspects(listing),
  }));
};

export const mergeListingIdentity = (rows: ListingDraft[], listings: Listing[]): ListingDraft[] =>
  rows.map((row) => {
    const match = matchingListing(row, listings);
    if (!match) return row;
    return {
      ...row,
      id: match.id,
      status: match.status,
      locked: listingLocked(match.status),
    };
  });

const shouldCopyPublishedUrl = (
  draftUrl: string,
  requestUrl: string | undefined,
  baselineUrl: string | undefined,
) => {
  if (draftUrl.trim() === "") return true;
  if (requestUrl !== undefined && draftUrl === requestUrl) return true;
  if (baselineUrl !== undefined && draftUrl === baselineUrl) return true;
  return false;
};

const userDidNotEdit = (
  current: string,
  requestValue: string | undefined,
  baselineValue: string | undefined,
) => {
  if (requestValue !== undefined && current !== requestValue) return false;
  if (baselineValue !== undefined && current !== baselineValue) return false;
  return requestValue !== undefined || baselineValue !== undefined;
};

export const mergeListingDraftsAfterPublish = (
  rows: ListingDraft[],
  listings: Listing[],
  baselineRows: ListingDraft[],
  requestRows: ListingDraft[],
): ListingDraft[] =>
  mergeListingIdentity(rows, listings).map((row) => {
    const match = matchingListing(row, listings);
    if (!match) return row;
    const requestRow = matchingDraft(row, requestRows);
    const baselineRow = matchingDraft(row, baselineRows);
    return {
      ...row,
      url: shouldCopyPublishedUrl(row.url, requestRow?.url, baselineRow?.url) ? match.url : row.url,
      categoryId: userDidNotEdit(row.categoryId, requestRow?.categoryId, baselineRow?.categoryId)
        ? listingCategoryId(match)
        : row.categoryId,
      aspects: userDidNotEdit(row.aspects, requestRow?.aspects, baselineRow?.aspects)
        ? listingAspects(match)
        : row.aspects,
    };
  });

export const readPrice = (value: string) => (MONEY.test(value) ? Number(value) : undefined);

export const aspectPairs = (value: string) =>
  value.split("\n").flatMap((line) => {
    const [name, ...rest] = line.split("=");
    const aspectValue = rest.join("=").trim();
    if (!name?.trim() || aspectValue === "") return [];
    return [{ name: name.trim(), value: aspectValue }];
  });

const draftSnapshot = (price: string, rows: ListingDraft[]) =>
  JSON.stringify({
    price,
    rows: rows.map((row) => ({
      key: row.key,
      id: row.id,
      platform: row.platform,
      price: row.price,
      url: row.url,
      categoryId: row.categoryId,
      aspects: row.aspects,
    })),
  });

export const listingFieldsDirty = (
  initialPrice: string,
  initialRows: ListingDraft[],
  price: string,
  rows: ListingDraft[],
): boolean => draftSnapshot(initialPrice, initialRows) !== draftSnapshot(price, rows);

export const listingSaveKind = (mode: "list" | "edit", rows: ListingDraft[]): "list" | "edit" =>
  mode === "list" && rows.some((row) => !row.locked && isListingUrl(row.url.trim())) ? "list" : "edit";

export const validateListingSave = (
  price: string,
  rows: ListingDraft[],
): { ok: true; parsed: number } | { ok: false; priceError: string | null; rowError: string | null } => {
  const parsed = readPrice(price);
  const priceError = parsed === undefined ? "Enter a list price of zero or more." : null;
  const invalid = rows.find((row) => !row.locked && row.url.trim() !== "" && !isListingUrl(row.url.trim()));
  const activeCount = rows.filter((row) => !row.locked && isListingUrl(row.url.trim())).length;
  const canSaveDraft = rows.some((row) => !row.locked && isApiPlatform(row.platform));
  const rowError = invalid
    ? "Each listing URL must be http or https."
    : activeCount === 0 && !canSaveDraft
      ? "Add at least one listing URL."
      : null;

  if (parsed === undefined || rowError) return { ok: false, priceError, rowError };
  return { ok: true, parsed };
};

export const listingRowBody = (row: ListingDraft, parsedPrice: number, original: Listing | undefined) => ({
  platform: row.platform,
  price: readPrice(row.price) ?? parsedPrice,
  url: row.url.trim(),
  status: isListingUrl(row.url.trim()) ? "active" as const : "draft" as const,
  category_id: row.categoryId.trim() === "" ? null : row.categoryId.trim(),
  details: {
    aspects: aspectPairs(row.aspects),
    ...(original?.details.dimensions ? { dimensions: original.details.dimensions } : {}),
    ...(original?.details.offer_id ? { offer_id: original.details.offer_id } : {}),
  },
});

export const publishFailureMessage = (lastError: string | null | undefined): string =>
  lastError && lastError.trim() !== "" ? lastError : "Publish failed.";
