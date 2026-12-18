import { seedListedItem, seedReadyToListItem } from "../fixtures/api";
import { expect, test } from "../fixtures/test";
import { expectToast, uniqueStamp } from "../helpers/ui";

test.describe("listings", () => {
  test("list item", async ({ page }) => {
    const stamp = uniqueStamp();
    const { item } = await seedReadyToListItem(stamp);

    await page.goto("/queue");
    await expect(page.getByRole("table", { name: "Queue" })).toBeVisible();
    const row = page.getByRole("row").filter({ hasText: item.name });
    await expect(row).toBeVisible();
    await row.click();

    await expect(page).toHaveURL(new RegExp(`/listings/${item.id}`));
    await page.getByLabel("Asking price").fill("29.99");
    await page.getByLabel("Platform").selectOption("other");
    await page.getByLabel("Listing URL").fill(`https://example.com/manual/${stamp}`);
    await page.getByRole("button", { name: "List" }).click();

    await expectToast(page, "Item listed");
    await expect(page).toHaveURL(/\/queue/);
    await expect(page.getByRole("row").filter({ hasText: item.name })).toHaveCount(0);

    await page.goto("/listings");
    await expect(page.getByRole("button", { name: `Edit ${item.name}` })).toBeVisible();
  });

  test("take down listing", async ({ page }) => {
    const stamp = uniqueStamp();
    const { item } = await seedListedItem(stamp);

    await page.goto("/listings");
    await page.getByRole("button", { name: `Edit ${item.name}` }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${item.id}`));
    await page.getByRole("button", { name: "Take down" }).click();

    await expectToast(page, "Listing taken down");
    await expect(page).toHaveURL(/\/queue/);
    await expect(page.getByRole("row").filter({ hasText: item.name })).toBeVisible();
  });

  test("mark item as sold", async ({ page }) => {
    const stamp = uniqueStamp();
    const { item } = await seedListedItem(stamp, `https://example.com/sold/${stamp}`);

    await page.goto("/listings");
    await expect(page.getByRole("button", { name: `Edit ${item.name}` })).toBeVisible();
    await page.getByRole("button", { name: "Sold" }).click();

    const dialog = page.getByRole("dialog").filter({ hasText: "Mark sold" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Sale price").fill("25");
    await dialog.getByRole("button", { name: "Sold" }).click();

    await expectToast(page, "Marked sold");
    await expect(page.getByRole("button", { name: `Edit ${item.name}` })).toHaveCount(0);
  });
});
