import { describe, expect, it } from "vitest";

import { MAX_LISTING_PHOTOS, canAddPhotos, movePhotoIds } from "./listingPhotos";

describe("listing photo helpers", () => {
  it("moves a photo earlier or later without dropping ids", () => {
    expect(movePhotoIds([10, 20, 30], 1, -1)).toEqual([20, 10, 30]);
    expect(movePhotoIds([10, 20, 30], 1, 1)).toEqual([10, 30, 20]);
    expect(movePhotoIds([10, 20, 30], 0, -1)).toEqual([10, 20, 30]);
    expect(movePhotoIds([10, 20, 30], 2, 1)).toEqual([10, 20, 30]);
  });

  it("stops adding photos at the gallery limit", () => {
    expect(MAX_LISTING_PHOTOS).toBe(8);
    expect(canAddPhotos(7)).toBe(true);
    expect(canAddPhotos(8)).toBe(false);
  });
});
