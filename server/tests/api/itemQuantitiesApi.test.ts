import { describe, expect, it } from 'vitest';

import { bindTenant } from '@/auth/tenant.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Quantity = { name: string; sku: string; quantity: number };

describe('item quantities API', () => {
  it('returns quantities and sorts them over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Qty ${stamp}`;
    const skuA = `sku-a-${stamp}`;
    const skuB = `sku-b-${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: canonical,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 13.5,
          freight_cost: 0,
          notes: `qty-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };

        await bindTenant(tx, getSuiteBusinessId());
        await tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Widget',
          sku: skuA,
          condition: 'used_good',
          allocated_cost: '12.50',
          status: 'purchased'
        });
        await bindTenant(tx, getSuiteBusinessId());
        await tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Gadget',
          sku: skuB,
          condition: 'new',
          allocated_cost: '0.00',
          status: 'listed'
        });
        await bindTenant(tx, getSuiteBusinessId());
        await tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Widget',
          sku: skuA,
          condition: 'used_good',
          allocated_cost: '1.00',
          status: 'purchased'
        });

        const all = await apiRequest(baseUrl, 'GET', '/items/quantities');
        expect(all.status).toBe(200);
        const quantities = (all.json satisfies Quantity[]).filter((row) => row.sku === skuA || row.sku === skuB);
        expect(quantities).toEqual([
          { name: 'Widget', sku: skuA, quantity: 2 },
          { name: 'Gadget', sku: skuB, quantity: 1 }
        ]);

        const probe = async (sortOnColumn: string, order: string) => {
          const response = await apiRequest(
            baseUrl,
            'GET',
            `/items/quantities${toQuery({ sortOnColumn, order })}`
          );
          expect(response.status).toBe(200);
          return (response.json satisfies Quantity[]).filter((row) => row.sku === skuA || row.sku === skuB);
        };

        expect((await probe('name', 'asc')).map((row) => row.name)).toEqual(['Gadget', 'Widget']);
        expect((await probe('name', 'desc')).map((row) => row.name)).toEqual(['Widget', 'Gadget']);
        expect((await probe('sku', 'asc')).map((row) => row.sku)).toEqual([skuA, skuB]);
        expect((await probe('sku', 'desc')).map((row) => row.sku)).toEqual([skuB, skuA]);
        expect((await probe('quantity', 'asc')).map((row) => row.quantity)).toEqual([1, 2]);
        expect((await probe('quantity', 'desc')).map((row) => row.quantity)).toEqual([2, 1]);
      });
    });
  });
});
