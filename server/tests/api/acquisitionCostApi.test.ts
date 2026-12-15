import { describe, expect, it } from 'vitest';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type AcquisitionItem = {
  acquisition_id: number;
  sku: string;
  status: string;
  allocated_cost: number;
};

type AcquisitionCreated = {
  id: number;
  items: AcquisitionItem[];
};

describe('acquisition cost API', () => {
  it('expands bulk items and allocates landed cost over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Bulk ${stamp}`;
    const skuBulk = `sku-bulk-${stamp}`;
    const skuBulkFail = `sku-bulk-fail-${stamp}`;
    const lineBase = { name: 'Kirkland Peanuts', condition: 'new', status: 'purchased' };
    const bulkRequest = {
      supplier_name: canonical,
      purchase_date: '2026-11-21T15:00:00.000Z',
      purchase_price: 40,
      notes: `bulk-${stamp}`
    };
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical })).status).toBe(201);

        const bulkRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          ...bulkRequest,
          items: [
            { ...lineBase, sku: skuBulk, quantity: 15, allocated_cost: 37.45 },
            {
              name: 'Paper Towels',
              sku: `${skuBulk}-pt`,
              condition: 'new',
              status: 'purchased',
              quantity: 1,
              allocated_cost: 2.55
            }
          ]
        });
        expect(bulkRes.status).toBe(201);
        const bulk = bulkRes.json satisfies AcquisitionCreated;
        const bulkPeanuts = bulk.items.filter((item) => item.sku === skuBulk);
        expect(bulk.items).toHaveLength(16);
        expect(bulkPeanuts).toHaveLength(15);
        expect(bulk.items.every((item) => item.acquisition_id === bulk.id && item.status === 'purchased')).toBe(true);
        expect(Math.round(bulkPeanuts.reduce((total, item) => total + item.allocated_cost, 0) * 100)).toBe(3745);

        const quantities = await apiRequest(baseUrl, 'GET', '/items/quantities');
        expect(quantities.status).toBe(200);
        const peanutQuantity = (quantities.json satisfies Array<{ sku: string; quantity: number }>).find(
          (row) => row.sku === skuBulk
        );
        expect(peanutQuantity?.quantity).toBe(15);

        const noItemsRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          ...bulkRequest,
          notes: `bulk-none-${stamp}`
        });
        expect(noItemsRes.status).toBe(201);
        expect((noItemsRes.json satisfies AcquisitionCreated).items).toHaveLength(0);

        const failingNote = `bulk-fail-${stamp}`;
        await tx.execute(tx.raw.sql`SAVEPOINT acquisition_items_failure`.affectedCount().build());
        const failing = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          ...bulkRequest,
          purchase_price: 4,
          notes: failingNote,
          items: [
            { ...lineBase, sku: skuBulkFail, quantity: 2, allocated_cost: 5 },
            { ...lineBase, sku: skuBulkFail, quantity: 1, allocated_cost: -1 }
          ]
        });
        expect(failing.status).toBe(400);
        await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT acquisition_items_failure`.affectedCount().build());

        const afterFailure = await apiRequest(baseUrl, 'GET', '/acquisitions');
        expect(
          (afterFailure.json satisfies { acquisitions: Array<{ notes: string | null }> }).acquisitions.some(
            (row) => row.notes === failingNote
          )
        ).toBe(false);
        const failedQuantity = (
          (await apiRequest(baseUrl, 'GET', '/items/quantities')).json satisfies Array<{ sku: string }>
        ).find((row) => row.sku === skuBulkFail);
        expect(failedQuantity).toBeUndefined();

        const evenRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          ...bulkRequest,
          purchase_price: 10,
          freight_cost: 2.5,
          notes: `alloc-even-${stamp}`,
          items: [
            { ...lineBase, sku: `${skuBulk}-even-a`, quantity: 1 },
            { ...lineBase, sku: `${skuBulk}-even-b`, quantity: 1 }
          ]
        });
        expect(evenRes.status).toBe(201);
        const even = evenRes.json satisfies AcquisitionCreated;
        expect(even.items.map((item) => item.allocated_cost).join()).toBe('6.25,6.25');

        const mixedRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          ...bulkRequest,
          purchase_price: 10,
          freight_cost: 0,
          notes: `alloc-mixed-${stamp}`,
          items: [
            { ...lineBase, sku: `${skuBulk}-mixed-explicit`, quantity: 1, allocated_cost: 3.33 },
            { ...lineBase, sku: `${skuBulk}-mixed-a`, quantity: 1 },
            { ...lineBase, sku: `${skuBulk}-mixed-b`, quantity: 1 }
          ]
        });
        expect(mixedRes.status).toBe(201);
        expect((mixedRes.json satisfies AcquisitionCreated).items.map((item) => item.allocated_cost).join()).toBe(
          '3.33,3.34,3.33'
        );

        const zeroRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          ...bulkRequest,
          purchase_price: 10,
          freight_cost: 0,
          notes: `alloc-zero-${stamp}`,
          items: [
            { ...lineBase, sku: `${skuBulk}-zero`, quantity: 1, allocated_cost: 0 },
            { ...lineBase, sku: `${skuBulk}-rest`, quantity: 1 }
          ]
        });
        expect(zeroRes.status).toBe(201);
        expect((zeroRes.json satisfies AcquisitionCreated).items.map((item) => item.allocated_cost).join()).toBe('0,10');
      });
    });
  });
});
