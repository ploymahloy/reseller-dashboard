import { describe, expect, it } from "vitest";

import { emptyQueueCopy, queueColumnsWithFilters } from "./queueColumns";

describe("queueColumnsWithFilters", () => {
  it("shows inventory columns for ready-to-list items", () => {
    const columns = queueColumnsWithFilters(40, ["new", "used_good"]);

    expect(columns.map((column) => column.header)).toEqual([
      "Name",
      "Acquisition ID",
      "SKU",
      "Cost",
      "Condition",
    ]);
    expect(columns.map((column) => column.id)).toEqual([
      "name",
      "acquisition_id",
      "sku",
      "allocated_cost",
      "condition",
    ]);
  });

  it("does not include listing-page columns", () => {
    const ids = queueColumnsWithFilters(0, []).map((column) => column.id);

    expect(ids).not.toContain("list_price");
    expect(ids).not.toContain("listing_url");
    expect(ids).not.toContain("actions");
  });
});

describe("emptyQueueCopy", () => {
  it("uses filter copy when filters are active", () => {
    expect(emptyQueueCopy(true)).toBe("No items match these filters");
  });

  it("uses queue copy when the queue is empty", () => {
    expect(emptyQueueCopy(false)).toBe("No items are ready to list");
  });
});
