import { describe, expect, it } from 'vitest';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Listing = { id: number; platform: string; status: string; price: number };
type Item = {
  id: number;
  status: string;
  allocated_cost: number;
  list_price: number | null;
  sold_price: number | null;
  sold_at: string | null;
  listings: Listing[];
};
type ItemPage = { items: Item[] };

const seedListedItem = async (baseUrl: string, stamp: string) => {
  expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: `Sale ${stamp}` })).status).toBe(201);
  const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
    supplier_name: `Sale ${stamp}`,
    purchase_date: '2026-12-01T15:00:00.000Z',
    purchase_price: 10,
    freight_cost: 0,
    notes: `sale-${stamp}`,
    items: [{ name: `Sold ${stamp}`, sku: `sold-${stamp}`, condition: 'used_good', quantity: 1, allocated_cost: 10 }]
  });
  expect(acquisitionRes.status).toBe(201);
  const acquisition = acquisitionRes.json satisfies { id: number };
  const page = (await apiRequest(baseUrl, 'GET', `/items${toQuery({ acquisition_id: acquisition.id })}`)).json as ItemPage;
  const item = page.items[0];
  expect(item).toBeTruthy();
  expect((await apiRequest(baseUrl, 'PATCH', `/items/${item!.id}`, { list_price: 25, status: 'ready_to_list' })).status).toBe(200);
  const listing = await apiRequest(baseUrl, 'POST', `/items/${item!.id}/listings`, {
    platform: 'other',
    price: 25,
    url: `https://example.com/sold/${stamp}`
  });
  expect(listing.status).toBe(200);
  return { item: item!, listing: listing.json as Listing };
};

describe('sale price API', () => {
  it('rejects a manual sale without a sold price', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const { listing } = await seedListedItem(baseUrl, stamp);
        const sold = await apiRequest(baseUrl, 'POST', `/listings/${listing.id}/sold`);
        expect(sold.status).toBe(400);
      });
    });
  });

  it('stores sold price and sold at when a listing is marked sold', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const { item, listing } = await seedListedItem(baseUrl, stamp);
        const before = Date.now();
        const sold = await apiRequest(baseUrl, 'POST', `/listings/${listing.id}/sold`, { sold_price: 22.5 });
        expect(sold.status).toBe(200);
        const after = (
          (await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: item.id })}`)).json as ItemPage
        ).items[0];
        expect(after?.status).toBe('sold');
        expect(after?.sold_price).toBe(22.5);
        expect(after?.sold_at).toBeTruthy();
        expect(new Date(after!.sold_at!).getTime()).toBeGreaterThanOrEqual(before - 1000);
      });
    });
  });

  it('rejects marking an item sold without a sold price', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const { item } = await seedListedItem(baseUrl, stamp);
        const patched = await apiRequest(baseUrl, 'PATCH', `/items/${item.id}`, { status: 'sold' });
        expect(patched.status).toBe(400);
      });
    });
  });

  it('lets a sold price be corrected after the sale', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const { item, listing } = await seedListedItem(baseUrl, stamp);
        expect((await apiRequest(baseUrl, 'POST', `/listings/${listing.id}/sold`, { sold_price: 20 })).status).toBe(200);
        const corrected = await apiRequest(baseUrl, 'PATCH', `/items/${item.id}`, { sold_price: 18 });
        expect(corrected.status).toBe(200);
        expect(corrected.json).toMatchObject({ sold_price: 18, status: 'sold' });
      });
    });
  });
});
