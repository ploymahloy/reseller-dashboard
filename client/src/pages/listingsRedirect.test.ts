import { describe, expect, it } from "vitest";

import { listingsTabRedirect } from "./listingsRedirect";

describe("listingsTabRedirect", () => {
  it("sends the old ready to list tab to Queue", () => {
    expect(listingsTabRedirect("ready_to_list")).toBe("/queue");
  });

  it("drops the listed tab query", () => {
    expect(listingsTabRedirect("listed")).toBe("/listings");
  });

  it("leaves a bare listings URL alone", () => {
    expect(listingsTabRedirect(null)).toBeNull();
    expect(listingsTabRedirect("other")).toBeNull();
  });
});
