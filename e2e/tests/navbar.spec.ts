import { expect, test } from "../fixtures/test";

test.describe("navbar brand", () => {
  test("shows the brand icon instead of the wordmark on compact screens", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/acquisitions");

    const header = page.getByRole("banner");
    await expect(header.getByRole("img", { name: "Reseller Dashboard" })).toBeVisible();
    await expect(header.getByText("Reseller Dashboard", { exact: true })).toBeHidden();
  });

  test("shows the brand icon on tablet-width compact screens", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/acquisitions");

    const header = page.getByRole("banner");
    await expect(header.getByRole("img", { name: "Reseller Dashboard" })).toBeVisible();
    await expect(header.getByText("Reseller Dashboard", { exact: true })).toBeHidden();
  });

  test("keeps the Reseller Dashboard wordmark on wide screens", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/acquisitions");

    const header = page.getByRole("banner");
    await expect(header.getByText("Reseller Dashboard", { exact: true })).toBeVisible();
    await expect(header.getByRole("img", { name: "Reseller Dashboard" })).toHaveCount(0);
  });

  test("draws the compact brand icon white in dark mode", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      localStorage.setItem("reseller-dashboard.theme", "dark");
    });
    await page.goto("/acquisitions");

    const icon = page.getByRole("banner").getByRole("img", { name: "Reseller Dashboard" });
    await expect(icon).toBeVisible();
    await expect(icon).toHaveCSS("color", "rgb(255, 255, 255)");
  });
});
