import { expect, type Page } from "@playwright/test";

export const uniqueStamp = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const expectToast = async (page: Page, title: string) => {
  await expect(page.getByRole("status").filter({ hasText: title })).toBeVisible();
};

export const fillAcquisitionBasics = async (
  page: Page,
  input: { purchaseDate?: string; purchasePrice?: string; freightCost?: string; notes?: string }
) => {
  await page.getByLabel(/Purchase date/).fill(input.purchaseDate ?? "2026-12-01");
  await page.getByLabel(/Purchase price/).fill(input.purchasePrice ?? "20.00");
  await page.getByLabel(/Freight cost/).fill(input.freightCost ?? "0");
  if (input.notes !== undefined) {
    await page.getByLabel(/^Notes/).fill(input.notes);
  }
};

export const selectExistingSupplier = async (page: Page, name: string) => {
  await page.getByRole("combobox", { name: /Supplier name/ }).selectOption(name);
};

export const addNewSupplierViaUi = async (page: Page, name: string) => {
  await page.getByLabel("Add new supplier").check();
  await page.getByRole("textbox", { name: /^Supplier name/ }).fill(name);
  await page.getByLabel("Confirm supplier name").fill(name);
  await page.getByRole("button", { name: "Add supplier" }).click();
  await expectToast(page, "Supplier uploaded");
};

export const addItemLine = async (
  page: Page,
  input: { name: string; sku: string; condition?: string; quantity?: string }
) => {
  await page.getByRole("button", { name: "Add item" }).click();
  const index = (await page.getByLabel(/^Item name/).count()) - 1;
  await page.getByLabel(/Item name/).nth(index).fill(input.name);
  await page.getByLabel(/^SKU/).nth(index).fill(input.sku);
  await page.getByLabel(/^Condition/).nth(index).selectOption(input.condition ?? "new");
  if (input.quantity) {
    await page.getByLabel(/^Quantity/).nth(index).fill(input.quantity);
  }
};

export const submitAcquisitionUpload = async (page: Page) => {
  await page.getByRole("main").getByRole("button", { name: "Upload" }).click();
};

export const openAcquisitionByNotes = async (page: Page, notes: string) => {
  await page.goto("/acquisitions");
  await expect(page.getByRole("table", { name: "Acquisitions" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: notes });
  await expect(row).toBeVisible();
  await row.click();
};
