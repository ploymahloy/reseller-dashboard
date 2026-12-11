import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { getItemQuantities } from '@/item/item.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';

describe('item quantities', () => {
  it('returns quantities and sorts them', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Qty ${stamp}`;
    const skuA = `sku-a-${stamp}`;
    const skuB = `sku-b-${stamp}`;

    await withRollback(async (tx) => {
      await createSupplier({ name: canonical });
      const acquisition = await createAcquisition({
        supplier_name: canonical,
        purchase_date: new Date('2026-11-20T15:00:00.000Z'),
        purchase_price: 13.5,
        freight_cost: 0,
        notes: `qty-${stamp}`
      });

      await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Widget',
        sku: skuA,
        condition: 'used_good',
        allocated_cost: '12.50',
        status: 'purchased'
      });
      await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Gadget',
        sku: skuB,
        condition: 'new',
        allocated_cost: '0.00',
        status: 'listed'
      });
      await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Widget',
        sku: skuA,
        condition: 'used_good',
        allocated_cost: '1.00',
        status: 'purchased'
      });

      const quantities = (await getItemQuantities()).filter((row) => row.sku === skuA || row.sku === skuB);
      expect(quantities).toEqual([
        { name: 'Widget', sku: skuA, quantity: 2 },
        { name: 'Gadget', sku: skuB, quantity: 1 }
      ]);

      const probeQuantities = async (sortOnColumn: 'name' | 'sku' | 'quantity', order: 'asc' | 'desc') =>
        (await getItemQuantities(sortOnColumn, order)).filter((row) => row.sku === skuA || row.sku === skuB);

      expect((await probeQuantities('name', 'asc')).map((row) => row.name)).toEqual(['Gadget', 'Widget']);
      expect((await probeQuantities('name', 'desc')).map((row) => row.name)).toEqual(['Widget', 'Gadget']);
      expect((await probeQuantities('sku', 'asc')).map((row) => row.sku)).toEqual([skuA, skuB]);
      expect((await probeQuantities('sku', 'desc')).map((row) => row.sku)).toEqual([skuB, skuA]);
      expect((await probeQuantities('quantity', 'asc')).map((row) => row.quantity)).toEqual([1, 2]);
      expect((await probeQuantities('quantity', 'desc')).map((row) => row.quantity)).toEqual([2, 1]);
    });
  });
});
