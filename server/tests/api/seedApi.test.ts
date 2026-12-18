import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ItemCondition, ItemStatus } from 'shared/item.schema';
import { ListingPlatform, ListingStatus } from 'shared/listing.schema';
import { seedDemoInventory, seedIfEmpty } from '@/seed/seed-inventory.js';

import { withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Listing = {
  platform: string;
  status: string;
  last_error: string | null;
  details: { aspects: Array<{ name: string; value: string }>; dimensions?: unknown };
};

type Item = {
  id: number;
  name: string;
  sku: string;
  status: string;
  condition: string;
  list_price: number | null;
  sold_price: number | null;
  sold_at: string | null;
  thumbnail_url: string | null;
  listings: Listing[];
};

type ItemPage = { items: Item[]; total_items: number };
type AcquisitionPage = { acquisitions: Array<{ id: number; supplier_name: string; manifest: string | null }>; total_items: number };
type ProfitReport = {
  summary: {
    revenue: number;
    cost: number;
    scrap_losses: number;
    net_profit: number;
  };
  items: Array<{ status: string; sold_price: number | null; profit: number | null; sold_at: string | null }>;
  suppliers: Array<{ supplier_name: string }>;
};

const allItems = async (baseUrl: string) => {
  const page = (await apiRequest(baseUrl, 'GET', `/items${toQuery({ page_size: 100 })}`)).json as ItemPage;
  expect(page.total_items).toBe(page.items.length);
  return page.items;
};

describe('development seed', () => {
  let imageDir = '';

  beforeEach(async () => {
    imageDir = await mkdtemp(join(tmpdir(), 'reseller-seed-'));
    process.env['IMAGE_DIR'] = imageDir;
    process.env['PUBLIC_API_URL'] = 'http://media.test';
  });

  afterEach(async () => {
    delete process.env['IMAGE_DIR'];
    delete process.env['PUBLIC_API_URL'];
    await rm(imageDir, { recursive: true, force: true });
  });

  it('fills a business with every item, listing, and report state the app can show', async () => {
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        await seedDemoInventory(getSuiteBusinessId());

        const suppliers = (await apiRequest(baseUrl, 'GET', '/suppliers')).json as string[];
        expect(suppliers.length).toBeGreaterThanOrEqual(4);

        const acquisitions = (await apiRequest(baseUrl, 'GET', `/acquisitions${toQuery({ page_size: 100 })}`))
          .json as AcquisitionPage;
        expect(acquisitions.total_items).toBeGreaterThanOrEqual(6);
        expect(acquisitions.acquisitions.some((row) => row.manifest !== null && row.manifest !== '')).toBe(true);

        const items = await allItems(baseUrl);
        expect(new Set(items.map((item) => item.status))).toEqual(new Set(ItemStatus.options));
        expect(new Set(items.map((item) => item.condition))).toEqual(new Set(ItemCondition.options));

        const skuCounts = new Map<string, number>();
        for (const item of items) skuCounts.set(item.sku, (skuCounts.get(item.sku) ?? 0) + 1);
        expect([...skuCounts.values()].some((count) => count > 1)).toBe(true);

        const queue = (await apiRequest(baseUrl, 'GET', `/items${toQuery({ status: 'ready_to_list', page_size: 100 })}`))
          .json as ItemPage;
        expect(queue.total_items).toBeGreaterThan(10);
        expect(queue.items.every((item) => item.list_price !== null)).toBe(true);

        const listingsPage = (
          await apiRequest(baseUrl, 'GET', `/items${toQuery({ status: 'listed', pending_takedown: 'true', page_size: 100 })}`)
        ).json as ItemPage;
        expect(listingsPage.total_items).toBeGreaterThan(10);
        expect(listingsPage.items.some((item) => item.thumbnail_url !== null)).toBe(true);
        expect(listingsPage.items.some((item) => item.listings.filter((listing) => listing.status === 'active').length > 1)).toBe(
          true
        );
        expect(listingsPage.items.some((item) => item.listings.some((listing) => listing.status === 'end_pending'))).toBe(true);
        expect(listingsPage.items.some((item) => item.listings.some((listing) => listing.last_error))).toBe(true);

        const listings = items.flatMap((item) => item.listings);
        expect(new Set(listings.map((listing) => listing.platform))).toEqual(new Set(ListingPlatform.options));
        expect(new Set(listings.map((listing) => listing.status))).toEqual(new Set(ListingStatus.options));
        expect(listings.some((listing) => listing.status === 'draft')).toBe(true);
        expect(listings.some((listing) => (listing.details.aspects?.length ?? 0) > 0 && listing.details.dimensions)).toBe(true);

        const report = (await apiRequest(baseUrl, 'GET', '/reports/profit')).json as ProfitReport;
        expect(report.summary.revenue).toBeGreaterThan(0);
        expect(report.summary.cost).toBeGreaterThan(0);
        expect(report.summary.scrap_losses).toBeGreaterThan(0);
        expect(report.summary.net_profit).toBe(report.summary.revenue - report.summary.cost);
        expect(report.suppliers.length).toBeGreaterThan(1);
        expect(report.items.some((item) => item.status === 'sold' && (item.profit ?? 0) > 0)).toBe(true);
        expect(report.items.some((item) => (item.profit ?? 0) < 0 && item.status !== 'scrapped')).toBe(true);
        expect(report.items.some((item) => item.status === 'scrapped')).toBe(true);

        const soldDates = [
          ...new Set(
            report.items
              .filter((item) => item.sold_at !== null)
              .map((item) => item.sold_at!.slice(0, 10))
          )
        ];
        expect(soldDates.length).toBeGreaterThan(1);

        const ranged = (
          await apiRequest(baseUrl, 'GET', `/reports/profit${toQuery({ sold_from: soldDates[0], sold_to: soldDates[0] })}`)
        ).json as ProfitReport;
        expect(ranged.summary.revenue).toBeLessThan(report.summary.revenue);
      });
    });
  });

  it('skips seeding when the business already has inventory', async () => {
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: 'Existing Seed Guard' })).status).toBe(201);

        const result = await seedIfEmpty(getSuiteBusinessId());
        expect(result).toBe('skipped');

        const suppliers = (await apiRequest(baseUrl, 'GET', '/suppliers')).json as string[];
        expect(suppliers).toEqual(['Existing Seed Guard']);

        const items = (await apiRequest(baseUrl, 'GET', `/items${toQuery({ page_size: 100 })}`)).json as ItemPage;
        expect(items.total_items).toBe(0);
      });
    });
  });
});
