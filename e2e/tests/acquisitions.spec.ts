import { seedAcquisition, seedSupplier } from "../fixtures/api";
import { expect, test } from "../fixtures/test";
import {
  addItemLine,
  addNewSupplierViaUi,
  expectToast,
  fillAcquisitionBasics,
  openAcquisitionByNotes,
  selectExistingSupplier,
  submitAcquisitionUpload,
  uniqueStamp,
} from "../helpers/ui";

test.describe("acquisitions", () => {
  test("add acquisition with items", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = `E2E Existing ${stamp}`;
    await seedSupplier(supplier);

    await page.goto("/upload");
    await selectExistingSupplier(page, supplier);
    await fillAcquisitionBasics(page, { notes: `with-items-${stamp}`, purchasePrice: "30.00" });
    await addItemLine(page, { name: `Camera ${stamp}`, sku: `cam-${stamp}` });
    await addItemLine(page, { name: `Lens ${stamp}`, sku: `lens-${stamp}` });
    await submitAcquisitionUpload(page);

    await expectToast(page, "Acquisition uploaded");
    await expect(page).toHaveURL(/\/acquisitions/);
    await expect(page.getByRole("row").filter({ hasText: `with-items-${stamp}` })).toBeVisible();
  });

  test("add acquisition with existing supplier", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = `E2E Known ${stamp}`;
    await seedSupplier(supplier);

    await page.goto("/upload");
    await selectExistingSupplier(page, supplier);
    await fillAcquisitionBasics(page, { notes: `existing-supplier-${stamp}` });
    await submitAcquisitionUpload(page);

    await expectToast(page, "Acquisition uploaded");
    await expect(page.getByRole("row").filter({ hasText: supplier })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: `existing-supplier-${stamp}` })).toBeVisible();
  });

  test("add acquisition with new supplier", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = `E2E Brand New ${stamp}`;

    await page.goto("/upload");
    await addNewSupplierViaUi(page, supplier);
    await fillAcquisitionBasics(page, { notes: `new-supplier-${stamp}` });
    await submitAcquisitionUpload(page);

    await expectToast(page, "Acquisition uploaded");
    await expect(page.getByRole("row").filter({ hasText: supplier })).toBeVisible();
  });

  test("add acquisition without items", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = `E2E Empty Lot ${stamp}`;
    await seedSupplier(supplier);

    await page.goto("/upload");
    await selectExistingSupplier(page, supplier);
    await fillAcquisitionBasics(page, { notes: `no-items-${stamp}`, purchasePrice: "12.50", freightCost: "2.00" });
    await submitAcquisitionUpload(page);

    await expectToast(page, "Acquisition uploaded");
    await openAcquisitionByNotes(page, `no-items-${stamp}`);
    await expect(page.getByText("No items in this acquisition.")).toBeVisible();
  });

  test("add items to existing acquisitions", async ({ page }) => {
    const stamp = uniqueStamp();
    const supplier = await seedSupplier(`E2E Add Items ${stamp}`);
    await seedAcquisition({
      supplier_name: supplier,
      notes: `add-item-${stamp}`,
      purchase_price: 15,
    });

    await openAcquisitionByNotes(page, `add-item-${stamp}`);
    await page.getByRole("button", { name: "Item", exact: true }).click();
    await page.getByLabel("Name for new item").fill(`Added ${stamp}`);
    await page.getByLabel("SKU for new item").fill(`added-${stamp}`);
    await page.getByLabel("Cost for new item").fill("7.50");
    await page.getByLabel("Condition for new item").selectOption("used_good");
    await page.getByRole("button", { name: "Save item" }).click();

    await expectToast(page, "Item added");
    await expect(page.getByRole("heading", { name: `Added ${stamp}` })).toBeVisible();
    await expect(page.getByText(`added-${stamp}`, { exact: true })).toBeVisible();
  });
});
