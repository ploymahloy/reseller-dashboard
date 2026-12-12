import { describe, expect, it } from "vitest";

import { emptyListingCopy, listingColumnsWithFilters } from "./listingColumns";

describe("emptyListingCopy", () => {
  it("uses filter copy when filters are active", () => {
    expect(emptyListingCopy("ready_to_list", true)).toBe("No items match these filters");
    expect(emptyListingCopy("listed", true)).toBe("No items match these filters");
  });

  it("uses queue copy for ready to list items", () => {
    expect(emptyListingCopy("ready_to_list", false)).toBe("No items are ready to list");
  });

  it("uses listed copy for listed items", () => {
    expect(emptyListingCopy("listed", false)).toBe("No listed items");
  });
});

describe("listingColumnsWithFilters", () => {
  it("adds Date Listed as a sort-only column", () => {
    const columns = listingColumnsWithFilters(0, 0, []);
    const dateListed = columns.find((column) => column.id === "date_listed");
    expect(dateListed?.header).toBe("Date Listed");
    expect(dateListed?.sortable).toBe(true);
    expect(dateListed?.filter).toBeUndefined();
  });
});
