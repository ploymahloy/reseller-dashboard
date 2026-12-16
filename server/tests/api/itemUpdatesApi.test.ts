import { describe, expect, it } from 'vitest';

import { bindTenant } from '@/auth/tenant.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Item = {
  id: number;
  sku: string;
  name: string;
  status: string;
  condition: string;
  allocated_cost: number;
  list_price: number | null;
  listing_url: string;
};

type ItemPage = {
  items: Item[];
  total_items: number;
  highest_list_price?: number;
};

describe('item updates API', () => {
  it('updates items singly and in batch with listing rules over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Update ${stamp}`;
    const skuA = `sku-a-${stamp}`;
    const skuB = `sku-b-${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: canonical,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 12.5,
          freight_cost: 0,
          notes: `update-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };

        const listedA = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Widget',
          sku: skuA,
          condition: 'used_good',
          allocated_cost: '12.50',
          status: 'purchased'
        }));
        const listedB = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Gadget',
          sku: skuB,
          condition: 'new',
          allocated_cost: '0.00',
          status: 'listed'
        }));

        const statusOnly = await apiRequest(baseUrl, 'PATCH', `/items/${listedA.id}`, { status: 'inspecting' });
        expect(statusOnly.status).toBe(200);
        expect(statusOnly.json).toMatchObject({ id: listedA.id, status: 'inspecting', allocated_cost: 12.5 });

        const repriced = await apiRequest(baseUrl, 'PATCH', `/items/${listedA.id}`, { allocated_cost: 4 });
        expect(repriced.status).toBe(200);
        expect(repriced.json).toMatchObject({ allocated_cost: 4, status: 'inspecting', list_price: null });

        expect((await apiRequest(baseUrl, 'PATCH', `/items/${listedA.id}`, { status: 'listed' })).status).toBe(400);
        expect(
          (await apiRequest(baseUrl, 'PATCH', `/items/${listedA.id}`, { status: 'listed', list_price: 20 })).status
        ).toBe(400);

        const listedWithPrice = await apiRequest(baseUrl, 'PATCH', `/items/${listedA.id}`, {
          status: 'listed',
          list_price: 20,
          listing_url: 'https://shop.example/a'
        });
        expect(listedWithPrice.status).toBe(200);
        expect(listedWithPrice.json).toMatchObject({
          status: 'listed',
          list_price: 20,
          listing_url: 'https://shop.example/a',
          allocated_cost: 4
        });

        const pricedOnly = await apiRequest(baseUrl, 'PATCH', `/items/${listedB.id}`, {
          list_price: 9.5,
          listing_url: 'https://shop.example/b'
        });
        expect(pricedOnly.status).toBe(200);
        expect(pricedOnly.json).toMatchObject({
          id: listedB.id,
          list_price: 9.5,
          listing_url: 'https://shop.example/b',
          allocated_cost: 0,
          status: 'listed'
        });

        const takenDown = await apiRequest(baseUrl, 'PATCH', `/items/${listedA.id}`, { status: 'ready_to_list' });
        expect(takenDown.status).toBe(200);
        expect(takenDown.json).toMatchObject({
          status: 'ready_to_list',
          list_price: 20,
          listing_url: 'https://shop.example/a',
          allocated_cost: 4
        });

        const batchUpdated = await apiRequest(baseUrl, 'PATCH', '/items', {
          items: [
            { id: listedA.id, name: 'Batch Widget', status: 'inspecting' },
            { id: listedB.id, condition: 'like_new', allocated_cost: 1.25 }
          ]
        });
        expect(batchUpdated.status).toBe(200);
        const batchItems = (batchUpdated.json satisfies { items: Item[] }).items;
        expect(batchItems).toHaveLength(2);
        expect(batchItems[0]).toMatchObject({
          id: listedA.id,
          name: 'Batch Widget',
          status: 'inspecting',
          list_price: 20
        });
        expect(batchItems[1]).toMatchObject({
          id: listedB.id,
          condition: 'like_new',
          allocated_cost: 1.25,
          list_price: 9.5
        });

        const batchMissingUrl = await apiRequest(baseUrl, 'PATCH', '/items', {
          items: [
            { id: listedA.id, name: 'Should Not Matter' },
            { id: listedB.id, status: 'listed', list_price: 15, listing_url: '' }
          ]
        });
        expect(batchMissingUrl.status).toBe(400);
        expect((batchMissingUrl.json satisfies { id: number }).id).toBe(listedB.id);

        const byUrl = await apiRequest(
          baseUrl,
          'GET',
          `/items${toQuery({ acquisition_id: acquisition.id, listing_url: 'shop.example', sort: 'listing_url', order: 'asc' })}`
        );
        expect(((byUrl.json satisfies ItemPage).items).map((item) => item.listing_url)).toEqual([
          'https://shop.example/a',
          'https://shop.example/b'
        ]);

        const byPriceAsc = await apiRequest(
          baseUrl,
          'GET',
          `/items${toQuery({ acquisition_id: acquisition.id, list_price: 0, sort: 'list_price', order: 'asc' })}`
        );
        expect(((byPriceAsc.json satisfies ItemPage).items).map((item) => item.sku)).toEqual([skuB, skuA]);

        const byPriceDesc = await apiRequest(
          baseUrl,
          'GET',
          `/items${toQuery({ acquisition_id: acquisition.id, list_price: 0, sort: 'list_price', order: 'desc' })}`
        );
        expect(((byPriceDesc.json satisfies ItemPage).items).map((item) => item.sku)).toEqual([skuA, skuB]);

        const pricedPage = await apiRequest(
          baseUrl,
          'GET',
          `/items${toQuery({ acquisition_id: acquisition.id, list_price_max: 10, page: 1, page_size: 1 })}`
        );
        const page = pricedPage.json satisfies ItemPage;
        expect(page.items).toHaveLength(1);
        expect(page.items[0]?.sku).toBe(skuB);
        expect(page.items[0]?.list_price).toBe(9.5);
        expect(page.highest_list_price).toBe(20);
        expect(page.total_items).toBe(1);

        await tx.execute(tx.raw.sql`SAVEPOINT negative_list_price`.affectedCount().build());
        const negative = await apiRequest(baseUrl, 'PATCH', `/items/${listedB.id}`, { list_price: -1 });
        expect(negative.status).toBe(400);
        await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT negative_list_price`.affectedCount().build());
      });
    });
  });
});
