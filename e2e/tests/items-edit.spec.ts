import { seedAcquisition, seedSupplier } from "../fixtures/api";
import { expect, test } from "../fixtures/test";
import { expectToast, openAcquisitionByNotes, uniqueStamp } from "../helpers/ui";

test.describe("item edits", () => {
  test("edit items single", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = await seedSupplier(`E2E Edit One ${stamp}`);
    await seedAcquisition({
      supplier_name: supplier,
      notes: `edit-one-${stamp}`,
      purchase_price: 10,
      items: [
        {
          name: `Original ${stamp}`,
          sku: `orig-${stamp}`,
          condition: "new",
          quantity: 1,
          status: "purchased",
        },
      ],
    });

    await openAcquisitionByNotes(page, `edit-one-${stamp}`);
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel(`Name for Original ${stamp}`).fill(`Renamed ${stamp}`);
    await page.getByRole("button", { name: "Save" }).click();

    await expectToast(page, "Items updated");
    await expect(page.getByText("1 item saved.")).toBeVisible();
    await expect(page.getByText(`Renamed ${stamp}`)).toBeVisible();
  });

  test("edit items batch", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = await seedSupplier(`E2E Edit Batch ${stamp}`);
    await seedAcquisition({
      supplier_name: supplier,
      notes: `edit-batch-${stamp}`,
      purchase_price: 20,
      items: [
        {
          name: `Batch A ${stamp}`,
          sku: `batch-a-${stamp}`,
          condition: "new",
          quantity: 1,
          status: "purchased",
        },
        {
          name: `Batch B ${stamp}`,
          sku: `batch-b-${stamp}`,
          condition: "new",
          quantity: 1,
          status: "purchased",
        },
      ],
    });

    await openAcquisitionByNotes(page, `edit-batch-${stamp}`);
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel(`Name for Batch A ${stamp}`).fill(`Batch A Updated ${stamp}`);
    await page.getByLabel(`SKU for Batch B ${stamp}`).fill(`batch-b-updated-${stamp}`);
    await page.getByLabel(`Status for Batch A ${stamp}`).selectOption("inspecting");
    await page.getByLabel(`Status for Batch B ${stamp}`).selectOption("prep_required");
    await page.getByRole("button", { name: "Save" }).click();

    await expectToast(page, "Items updated");
    await expect(page.getByText("2 items saved.")).toBeVisible();
    await expect(page.getByText(`Batch A Updated ${stamp}`)).toBeVisible();
    await expect(page.getByText(`batch-b-updated-${stamp}`)).toBeVisible();
  });
});
