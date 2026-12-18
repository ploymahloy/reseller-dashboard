import { describe, expect, it } from "vitest";

import { type Item } from "@server/item/item.schema";
import { type Listing } from "@server/listing/listing.schema";

import {
  aspectPairs,
  listingDrafts,
  listingEditorHref,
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
  readPrice,
  validateListingSave,
} from "./listingEditor";

const listing = (overrides: Partial<Listing> = {}): Listing => ({
  id: 1,
  item_id: 15,
  platform: "ebay",
  status: "draft",
  price: 25,
  url: "",
  external_id: null,
  category_id: null,
  details: { aspects: [] },
  last_error: null,
  created_at: new Date("2026-12-01T00:00:00.000Z"),
  updated_at: new Date("2026-12-01T00:00:00.000Z"),
  ...overrides,
});

const item = (overrides: Partial<Item> = {}): Item => ({
  id: 15,
  acquisition_id: 1,
  name: "Sample Item 15",
  sku: "sku-15",
  condition: "refurbished",
  allocated_cost: 23.75,
  list_price: 25,
  sold_price: null,
  sold_at: null,
  listing_url: "",
  listings: [],
  thumbnail_url: null,
  status: "ready_to_list",
  created_at: new Date("2026-12-01T00:00:00.000Z"),
  updated_at: new Date("2026-12-01T00:00:00.000Z"),
  ...overrides,
});

describe("listing editor helpers", () => {
  it("seeds one eBay draft when the item has no listings", () => {
    expect(listingDrafts(item())).toEqual([{
      key: "new-0",
      id: null,
      platform: "ebay",
      price: "25.00",
      url: "",
      status: "draft",
      locked: false,
      categoryId: "",
      aspects: "",
    }]);
  });

  it("returns list, edit, or blocked from item status", () => {
    expect(listingEditorMode(item({ status: "ready_to_list" }))).toBe("list");
    expect(listingEditorMode(item({
      status: "ready_to_list",
      listings: [listing({ status: "end_pending" })],
    }))).toBe("blocked");
    expect(listingEditorMode(item({ status: "listed" }))).toBe("edit");
    expect(listingEditorMode(item({
      status: "listed",
      listings: [listing({ status: "end_pending" })],
    }))).toBe("edit");
    expect(listingEditorMode(item({ status: "sold" }))).toBe("blocked");
  });

  it("honors from and falls back by item status", () => {
    expect(listingEditorHref(15, "queue")).toBe("/listings/15?from=queue");
    expect(listingEditorHref(15, "listings")).toBe("/listings/15?from=listings");
    expect(listingEditorReturnPath("queue", "listed")).toBe("/queue");
    expect(listingEditorReturnPath("listings", "ready_to_list")).toBe("/listings");
    expect(listingEditorReturnPath(null, "listed")).toBe("/listings");
    expect(listingEditorReturnPath("other", "ready_to_list")).toBe("/queue");
    expect(listingEditorReturnLabel("/queue")).toBe("Back to Queue");
    expect(listingEditorReturnLabel("/listings")).toBe("Back to Listings");
  });

  it("treats price and URL edits as dirty listing fields", () => {
    const drafts = listingDrafts(item());
    expect(listingFieldsDirty("25.00", drafts, "25.00", drafts)).toBe(false);
    expect(listingFieldsDirty("25.00", drafts, "26.00", drafts)).toBe(true);
    expect(listingFieldsDirty("25.00", drafts, "25.00", [{ ...drafts[0]!, url: "https://example.com/item" }])).toBe(true);
  });

  it("parses ids, prices, aspects, save kind, and publish errors", () => {
    expect(parseListingEditorId("15")).toBe(15);
    expect(parseListingEditorId("0")).toBeNull();
    expect(parseListingEditorId("abc")).toBeNull();
    expect(readPrice("25.00")).toBe(25);
    expect(readPrice("25.999")).toBeUndefined();
    expect(aspectPairs("Brand=Canon\n\nModel=AE-1")).toEqual([
      { name: "Brand", value: "Canon" },
      { name: "Model", value: "AE-1" },
    ]);
    expect(listingSaveKind("list", listingDrafts(item()))).toBe("edit");
    expect(listingSaveKind("list", [{ ...listingDrafts(item())[0]!, url: "https://example.com/item" }])).toBe("list");
    expect(validateListingSave("", listingDrafts(item()))).toEqual({
      ok: false,
      priceError: "Enter a list price of zero or more.",
      rowError: null,
    });
    expect(publishFailureMessage("Offer rejected")).toBe("Offer rejected");
    expect(publishFailureMessage(null)).toBe("Publish failed.");
  });

  it("keeps failed-save identity merge from copying the server URL", () => {
    const drafts = listingDrafts(item({ listings: [listing({ url: "" })] }));
    const dirty = [{ ...drafts[0]!, price: "26.00" }];
    const published = listing({
      status: "active",
      url: "https://www.ebay.com/itm/1",
      price: 25,
    });
    expect(mergeListingIdentity(dirty, [published])).toEqual([{
      ...dirty[0]!,
      status: "active",
      locked: false,
    }]);
  });

  it("copies the published URL onto a dirty draft when the draft URL is empty", () => {
    const baseline = listingDrafts(item({ listings: [listing({ url: "" })] }));
    const requestRows = [{ ...baseline[0]!, price: "26.00" }];
    const published = listing({
      status: "active",
      url: "https://www.ebay.com/itm/1",
      price: 25,
    });
    const merged = mergeListingDraftsAfterPublish(requestRows, [published], baseline, requestRows);
    expect(merged[0]?.url).toBe("https://www.ebay.com/itm/1");
    expect(merged[0]?.price).toBe("26.00");
    expect(merged[0]?.status).toBe("active");
    expect(listingRowBody(merged[0]!, 26, published)).toMatchObject({
      url: "https://www.ebay.com/itm/1",
      status: "active",
      price: 26,
    });
  });

  it("copies the published URL when the dirty draft URL still matches the request or baseline", () => {
    const baseline = listingDrafts(item({
      listings: [listing({ url: "https://www.ebay.com/itm/old" })],
    }));
    const requestRows = [{ ...baseline[0]!, url: "https://example.com/edited", price: "27.00" }];
    const published = listing({
      status: "active",
      url: "https://www.ebay.com/itm/1",
      price: 25,
    });
    const fromBaseline = mergeListingDraftsAfterPublish(
      [{ ...baseline[0]!, price: "27.00" }],
      [published],
      baseline,
      [{ ...baseline[0]!, price: "27.00" }],
    );
    expect(fromBaseline[0]?.url).toBe("https://www.ebay.com/itm/1");
    expect(fromBaseline[0]?.price).toBe("27.00");

    const fromRequest = mergeListingDraftsAfterPublish(requestRows, [published], baseline, requestRows);
    expect(fromRequest[0]?.url).toBe("https://www.ebay.com/itm/1");
    expect(fromRequest[0]?.price).toBe("27.00");
  });

  it("keeps a URL the user edited after Publish started", () => {
    const baseline = listingDrafts(item({ listings: [listing({ url: "" })] }));
    const requestRows = [{ ...baseline[0]!, price: "26.00" }];
    const current = [{ ...requestRows[0]!, url: "https://example.com/later" }];
    const published = listing({
      status: "active",
      url: "https://www.ebay.com/itm/1",
      price: 25,
    });
    const merged = mergeListingDraftsAfterPublish(current, [published], baseline, requestRows);
    expect(merged[0]?.url).toBe("https://example.com/later");
    expect(merged[0]?.price).toBe("26.00");
  });

  it("copies unedited category and aspects after publish and keeps dirty edits", () => {
    const saved = listing({
      category_id: "123",
      details: { aspects: [{ name: "Brand", value: "Canon" }] },
    });
    const baseline = listingDrafts(item({ listings: [saved] }));
    const requestRows = [{ ...baseline[0]!, price: "26.00" }];
    const current = [{ ...requestRows[0]!, aspects: "Brand=Sony" }];
    const published = listing({
      status: "active",
      url: "https://www.ebay.com/itm/1",
      category_id: "999",
      details: { aspects: [{ name: "Brand", value: "Canon" }], offer_id: "offer-1" },
    });
    const merged = mergeListingDraftsAfterPublish(current, [published], baseline, requestRows);
    expect(merged[0]?.url).toBe("https://www.ebay.com/itm/1");
    expect(merged[0]?.price).toBe("26.00");
    expect(merged[0]?.categoryId).toBe("999");
    expect(merged[0]?.aspects).toBe("Brand=Sony");
  });
});
