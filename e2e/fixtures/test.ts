import { test as base, expect } from "@playwright/test";

import { sessionInitScript } from "./api";
import { wipeBusinessInventory } from "./cleanup";

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(sessionInitScript());
    await use(page);
    await wipeBusinessInventory();
  },
});

export { expect };
