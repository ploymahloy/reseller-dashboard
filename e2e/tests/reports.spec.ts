import { seedListedItem } from "../fixtures/api";
import { expect, test } from "../fixtures/test";
import { expectToast, uniqueStamp } from "../helpers/ui";

test.describe("reports", () => {
  test("shows profit after a sale", async ({ page }) => {
    const stamp = uniqueStamp();
    const { item } = await seedListedItem(stamp, `https://example.com/report/${stamp}`);

    await page.goto("/listings");
    await page.getByRole("button", { name: "Sold" }).click();
    const dialog = page.getByRole("dialog").filter({ hasText: "Mark sold" });
    await dialog.getByLabel("Sale price").fill("40");
    await dialog.getByRole("button", { name: "Sold" }).click();
    await expectToast(page, "Marked sold");

    await page.goto("/reports");
    const itemsTable = page.getByRole("table", { name: "Profit by item" });
    await expect(itemsTable).toBeVisible();
    await expect(itemsTable.getByRole("row").filter({ hasText: item.name })).toBeVisible();
    await expect(itemsTable.getByRole("row").filter({ hasText: "Net profit" })).toBeVisible();

    await page.getByRole("tab", { name: "Acquisitions" }).click();
    await expect(page.getByRole("table", { name: "Profit by acquisition" })).toBeVisible();

    await page.getByRole("tab", { name: "Suppliers" }).click();
    await expect(page.getByRole("table", { name: "Profit by supplier" })).toBeVisible();
  });
});
