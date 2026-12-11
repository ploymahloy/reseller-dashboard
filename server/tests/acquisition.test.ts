import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { describe, expect, it } from 'vitest';

import { CreateAcquisitionRequest } from '@/acquisition/acquisition.schema.js';
import { createAcquisition, getAcquisitions } from '@/acquisition/acquisition.service.js';
import { LINE_TOTALS_EXCEED_LANDED_COST, LINE_TOTALS_LEAVE_A_SHORTFALL } from '@/item/allocate.js';
import { getItemQuantities } from '@/item/item.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from './helpers/db.js';

describe('acquisition', () => {
  it('creates acquisitions and pages/filters them', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Acq ${stamp}`;

    await withRollback(async () => {
      await createSupplier({ name: canonical });

      const acquisition = await createAcquisition({
        supplier_name: canonical.toLowerCase(),
        purchase_date: new Date('2026-11-20T15:00:00.000Z'),
        purchase_price: 10.1,
        freight_cost: 2.5,
        notes: 'probe',
        manifest: 'lot A qty 2'
      });
      expect(acquisition.supplier_name).toBe(canonical);
      expect(acquisition.purchase_price).toBe(10.1);
      expect(acquisition.freight_cost).toBe(2.5);
      expect(acquisition.purchase_date).toBe('2026-11-20');
      expect(acquisition.notes).toBe('probe');
      expect(acquisition.manifest).toBe('lot A qty 2');

      const priced = await createAcquisition({
        supplier_name: canonical,
        purchase_date: new Date('2026-11-21T15:00:00.000Z'),
        purchase_price: 40,
        freight_cost: 0,
        notes: `page-${stamp}`
      });
      const firstAcquisitionId = Math.min(acquisition.id, priced.id);
      const secondAcquisitionId = Math.max(acquisition.id, priced.id);

      const firstAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 1, page_size: 1 });
      expect(firstAcquisitionPage.page).toBe(1);
      expect(firstAcquisitionPage.page_size).toBe(1);
      expect(firstAcquisitionPage.total_items).toBe(2);
      expect(firstAcquisitionPage.acquisitions).toHaveLength(1);
      expect(firstAcquisitionPage.acquisitions[0]?.id).toBe(firstAcquisitionId);

      const secondAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 2, page_size: 1 });
      expect(secondAcquisitionPage.page).toBe(2);
      expect(secondAcquisitionPage.page_size).toBe(1);
      expect(secondAcquisitionPage.total_items).toBe(2);
      expect(secondAcquisitionPage.acquisitions).toHaveLength(1);
      expect(secondAcquisitionPage.acquisitions[0]?.id).toBe(secondAcquisitionId);

      const emptyAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 3, page_size: 1 });
      expect(emptyAcquisitionPage.total_items).toBe(2);
      expect(emptyAcquisitionPage.acquisitions).toHaveLength(0);

      const defaultedAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page_size: 1 });
      expect(defaultedAcquisitionPage.page).toBe(1);
      expect(defaultedAcquisitionPage.acquisitions).toHaveLength(1);
      expect(defaultedAcquisitionPage.acquisitions[0]?.id).toBe(firstAcquisitionId);

      const cheapAcquisitionPage = await getAcquisitions({
        supplier_name: canonical,
        purchase_price_max: 10.1,
        page: 1,
        page_size: 1
      });
      expect(cheapAcquisitionPage.acquisitions).toHaveLength(1);
      expect(cheapAcquisitionPage.acquisitions[0]?.id).toBe(acquisition.id);
      expect(cheapAcquisitionPage.total_items).toBe(1);
      expect(cheapAcquisitionPage.highest_purchase_price).toBe(40);
      expect(cheapAcquisitionPage.highest_freight_cost).toBe(2.5);
    });
  });

  it('expands bulk items and allocates landed cost', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Bulk ${stamp}`;
    const skuBulk = `sku-bulk-${stamp}`;
    const skuBulkFail = `sku-bulk-fail-${stamp}`;
    const lineBase = { name: 'Kirkland Peanuts', condition: 'new' as const, status: 'purchased' as const };
    const bulkRequest = {
      supplier_name: canonical,
      purchase_date: new Date('2026-11-21T15:00:00.000Z'),
      purchase_price: 40,
      notes: `bulk-${stamp}`
    };

    await withRollback(async (tx) => {
      await createSupplier({ name: canonical });

      const bulk = await createAcquisition({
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
      const bulkPeanuts = bulk.items.filter((item) => item.sku === skuBulk);
      expect(bulk.items).toHaveLength(16);
      expect(bulkPeanuts).toHaveLength(15);
      expect(bulk.items.every((item) => item.acquisition_id === bulk.id && item.status === 'purchased')).toBe(true);
      expect(Math.round(bulkPeanuts.reduce((total, item) => total + item.allocated_cost, 0) * 100)).toBe(3745);

      const peanutQuantity = (await getItemQuantities()).find((row) => row.sku === skuBulk);
      expect(peanutQuantity?.quantity).toBe(15);

      const noItems = await createAcquisition({ ...bulkRequest, notes: `bulk-none-${stamp}` });
      expect(noItems.items).toHaveLength(0);

      const overCap = CreateAcquisitionRequest.safeParse({
        ...bulkRequest,
        items: [
          { ...lineBase, sku: skuBulk, quantity: 300, allocated_cost: 1 },
          { ...lineBase, sku: skuBulk, quantity: 201, allocated_cost: 1 }
        ]
      });
      expect(overCap.success).toBe(false);

      const atCap = CreateAcquisitionRequest.safeParse({
        ...bulkRequest,
        items: [{ ...lineBase, sku: skuBulk, quantity: 500, allocated_cost: 40 }]
      });
      expect(atCap.success).toBe(true);

      const defaultQuantity = CreateAcquisitionRequest.safeParse({
        ...bulkRequest,
        items: [{ ...lineBase, sku: skuBulk, allocated_cost: 40 }]
      });
      expect(defaultQuantity.success).toBe(true);
      if (defaultQuantity.success) {
        expect(defaultQuantity.data.items?.[0]?.quantity).toBe(1);
      }

      const failingNote = `bulk-fail-${stamp}`;
      await tx.execute(tx.raw.sql`SAVEPOINT acquisition_items_failure`.affectedCount().build());
      try {
        await createAcquisition({
          ...bulkRequest,
          purchase_price: 4,
          notes: failingNote,
          items: [
            { ...lineBase, sku: skuBulkFail, quantity: 2, allocated_cost: 5 },
            { ...lineBase, sku: skuBulkFail, quantity: 1, allocated_cost: -1 }
          ]
        });
        throw new Error('negative item cost insert succeeded');
      } catch (error) {
        if (error instanceof Error && error.message === 'negative item cost insert succeeded') throw error;
        expect(SqlQueryError.is(error) && error.sqlState === '23514').toBe(true);
        await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT acquisition_items_failure`.affectedCount().build());
      }
      const afterFailure = await getAcquisitions();
      expect(afterFailure.acquisitions.some((row) => row.notes === failingNote)).toBe(false);
      const failedQuantity = (await getItemQuantities()).find((row) => row.sku === skuBulkFail);
      expect(failedQuantity).toBeUndefined();

      const even = await createAcquisition({
        ...bulkRequest,
        purchase_price: 10,
        freight_cost: 2.5,
        notes: `alloc-even-${stamp}`,
        items: [
          { ...lineBase, sku: `${skuBulk}-even-a`, quantity: 1 },
          { ...lineBase, sku: `${skuBulk}-even-b`, quantity: 1 }
        ]
      });
      const evenCents = Math.round(even.items.reduce((total, item) => total + item.allocated_cost, 0) * 100);
      expect(even.items.map((item) => item.allocated_cost).join()).toBe('6.25,6.25');
      expect(evenCents).toBe(1250);

      const mixed = await createAcquisition({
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
      expect(mixed.items.map((item) => item.allocated_cost).join()).toBe('3.33,3.34,3.33');

      const explicitZero = await createAcquisition({
        ...bulkRequest,
        purchase_price: 10,
        freight_cost: 0,
        notes: `alloc-zero-${stamp}`,
        items: [
          { ...lineBase, sku: `${skuBulk}-zero`, quantity: 1, allocated_cost: 0 },
          { ...lineBase, sku: `${skuBulk}-rest`, quantity: 1 }
        ]
      });
      expect(explicitZero.items.map((item) => item.allocated_cost).join()).toBe('0,10');
    });
  });

  it('rejects line totals that miss or exceed landed cost', () => {
    const bulkRequest = {
      supplier_name: 'Any',
      purchase_date: new Date('2026-11-21T15:00:00.000Z'),
      purchase_price: 40,
      notes: 'validation'
    };
    const lineBase = { name: 'Kirkland Peanuts', condition: 'new' as const, status: 'purchased' as const };
    const issueMessages = (result: ReturnType<typeof CreateAcquisitionRequest.safeParse>) =>
      result.success ? [] : result.error.issues.map((issue) => issue.message);

    const overAllocated = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      purchase_price: 10,
      freight_cost: 2.5,
      items: [{ ...lineBase, sku: 'sku', quantity: 1, allocated_cost: 13 }]
    });
    expect(issueMessages(overAllocated)).toContain(LINE_TOTALS_EXCEED_LANDED_COST);

    const shortfall = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      purchase_price: 10,
      items: [{ ...lineBase, sku: 'sku', quantity: 1, allocated_cost: 4 }]
    });
    expect(issueMessages(shortfall)).toContain(LINE_TOTALS_LEAVE_A_SHORTFALL);
  });
});
