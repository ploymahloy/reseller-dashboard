import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { getItems } from '@/item/item.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { sameUtcDay, uniqueStamp, withRollback } from '../helpers/db.js';

describe('item list', () => {
  it('filters, sorts, pages, and aggregates items', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Items ${stamp}`;
    const skuA = `sku-a-${stamp}`;
    const skuB = `sku-b-${stamp}`;
    const skuFragment = `a-${stamp}`;

    const beforeItems = (await getItems()).items;

    await withRollback(async (tx) => {
      await createSupplier({ name: canonical });
      const acquisition = await createAcquisition({
        supplier_name: canonical,
        purchase_date: new Date('2026-11-20T15:00:00.000Z'),
        purchase_price: 12.5,
        freight_cost: 0,
        notes: `items-${stamp}`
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

      const listed = (await getItems()).items;
      const listedA = listed.find((item) => item.sku === skuA);
      const listedB = listed.find((item) => item.sku === skuB);
      expect(listedA?.allocated_cost).toBe(12.5);
      expect(listedA?.list_price).toBeNull();
      expect(listedA?.listing_url).toBe('');
      expect(listedA?.condition).toBe('used_good');
      expect(listedA?.acquisition_id).toBe(acquisition.id);
      expect(listedB?.status).toBe('listed');
      expect(listedB?.allocated_cost).toBe(0);
      expect(listedB?.list_price).toBeNull();
      expect(listedB?.listing_url).toBe('');
      if (!listedA || !listedB) throw new Error('probe items missing');

      expect((await getItems({ id: listedA.id })).items.map((item) => item.sku)).toEqual([skuA]);

      const byAcquisition = (await getItems({ acquisition_id: acquisition.id })).items;
      expect(byAcquisition).toHaveLength(2);
      expect(byAcquisition.every((item) => item.acquisition_id === acquisition.id)).toBe(true);
      expect(byAcquisition.some((item) => item.sku === skuA)).toBe(true);
      expect(byAcquisition.some((item) => item.sku === skuB)).toBe(true);

      const byName = (await getItems({ name: 'wid' })).items;
      expect(byName.some((item) => item.sku === skuA)).toBe(true);
      expect(byName.some((item) => item.sku === skuB)).toBe(false);
      expect(byName.every((item) => item.name.toLowerCase().includes('wid'))).toBe(true);

      const bySku = (await getItems({ sku: skuFragment })).items;
      expect(bySku.some((item) => item.sku === skuA)).toBe(true);
      expect(bySku.some((item) => item.sku === skuB)).toBe(false);
      expect(bySku.every((item) => item.sku.includes(skuFragment))).toBe(true);

      const byCondition = (await getItems({ condition: 'used_good' })).items;
      expect(byCondition.some((item) => item.sku === skuA)).toBe(true);
      expect(byCondition.some((item) => item.sku === skuB)).toBe(false);
      expect(byCondition.every((item) => item.condition === 'used_good')).toBe(true);

      const byCost = (await getItems({ allocated_cost: 12.5 })).items;
      expect(byCost.some((item) => item.sku === skuA)).toBe(true);
      expect(byCost.some((item) => item.sku === skuB)).toBe(false);
      expect(byCost.every((item) => item.allocated_cost >= 12.5)).toBe(true);

      const byCostRange = (await getItems({ allocated_cost: 0, allocated_cost_max: 0 })).items;
      expect(byCostRange.some((item) => item.sku === skuB)).toBe(true);
      expect(byCostRange.some((item) => item.sku === skuA)).toBe(false);
      expect(byCostRange.every((item) => item.allocated_cost <= 0)).toBe(true);

      const byStatus = (await getItems({ status: 'purchased' })).items;
      expect(byStatus.some((item) => item.sku === skuA)).toBe(true);
      expect(byStatus.some((item) => item.sku === skuB)).toBe(false);
      expect(byStatus.every((item) => item.status === 'purchased')).toBe(true);

      const byCreated = (await getItems({ created_at: listedA.created_at })).items;
      expect(byCreated.some((item) => item.sku === skuA)).toBe(true);
      expect(byCreated.some((item) => item.sku === skuB)).toBe(true);
      expect(byCreated.every((item) => sameUtcDay(item.created_at, listedA.created_at))).toBe(true);

      const byUpdated = (await getItems({ updated_at: listedA.updated_at })).items;
      expect(byUpdated.some((item) => item.sku === skuA)).toBe(true);
      expect(byUpdated.some((item) => item.sku === skuB)).toBe(true);
      expect(byUpdated.every((item) => sameUtcDay(item.updated_at, listedA.updated_at))).toBe(true);

      const firstId = Math.min(listedA.id, listedB.id);
      const secondId = Math.max(listedA.id, listedB.id);
      const firstPage = await getItems({ acquisition_id: acquisition.id, page: 1, page_size: 1 });
      expect(firstPage.page).toBe(1);
      expect(firstPage.page_size).toBe(1);
      expect(firstPage.total_items).toBe(2);
      expect(firstPage.items).toHaveLength(1);
      expect(firstPage.items[0]?.id).toBe(firstId);

      const secondPage = await getItems({ acquisition_id: acquisition.id, page: 2, page_size: 1 });
      expect(secondPage.page).toBe(2);
      expect(secondPage.page_size).toBe(1);
      expect(secondPage.total_items).toBe(2);
      expect(secondPage.items).toHaveLength(1);
      expect(secondPage.items[0]?.id).toBe(secondId);

      const emptyPage = await getItems({ acquisition_id: acquisition.id, page: 3, page_size: 1 });
      expect(emptyPage.total_items).toBe(2);
      expect(emptyPage.items).toHaveLength(0);

      const defaultedPage = await getItems({ acquisition_id: acquisition.id, page_size: 1 });
      expect(defaultedPage.page).toBe(1);
      expect(defaultedPage.items).toHaveLength(1);
      expect(defaultedPage.items[0]?.id).toBe(firstId);

      const byCostAsc = (await getItems({ acquisition_id: acquisition.id, sort: 'allocated_cost', order: 'asc' })).items;
      expect(byCostAsc.map((item) => item.sku)).toEqual([skuB, skuA]);
      const byCostDesc = (await getItems({ acquisition_id: acquisition.id, sort: 'allocated_cost', order: 'desc' })).items;
      expect(byCostDesc.map((item) => item.sku)).toEqual([skuA, skuB]);

      const costPage = await getItems({
        acquisition_id: acquisition.id,
        sort: 'allocated_cost',
        order: 'desc',
        page: 1,
        page_size: 1
      });
      expect(costPage.total_items).toBe(2);
      expect(costPage.items).toHaveLength(1);
      expect(costPage.items[0]?.sku).toBe(skuA);

      const cheapPage = await getItems({
        acquisition_id: acquisition.id,
        sort: 'allocated_cost',
        order: 'asc',
        page: 1,
        page_size: 1
      });
      expect(cheapPage.items[0]?.sku).toBe(skuB);
      expect(cheapPage.items[0]?.allocated_cost).toBe(0);
      expect(cheapPage.highest_allocated_cost).toBe(12.5);
      expect(cheapPage.highest_list_price).toBe(0);
      expect(cheapPage.total_items).toBe(2);
      expect(cheapPage.available_statuses).toHaveLength(2);
      expect(cheapPage.available_statuses).toEqual(expect.arrayContaining(['purchased', 'listed']));
      expect(cheapPage.available_conditions).toHaveLength(2);
      expect(cheapPage.available_conditions).toEqual(expect.arrayContaining(['used_good', 'new']));

      const namedOptions = await getItems({ acquisition_id: acquisition.id, name: 'Widget' });
      expect(namedOptions.items).toHaveLength(1);
      expect(namedOptions.items[0]?.sku).toBe(skuA);
      expect(namedOptions.available_statuses).toEqual(['purchased']);
      expect(namedOptions.available_conditions).toEqual(['used_good']);

      const cappedCost = await getItems({
        acquisition_id: acquisition.id,
        allocated_cost_max: 0,
        page: 1,
        page_size: 1
      });
      expect(cappedCost.items.every((item) => item.allocated_cost <= 0)).toBe(true);
      expect(cappedCost.highest_allocated_cost).toBe(12.5);

      const earlier = new Date('2020-01-01T00:00:00.000Z');
      const moved = await tx.orm.public.Item.where((item) => item.id.eq(listedA.id)).update({ created_at: earlier });
      expect(moved?.id).toBe(listedA.id);
      expect(moved?.created_at.getTime()).toBe(earlier.getTime());

      const byCreatedAsc = (await getItems({ acquisition_id: acquisition.id, sort: 'created_at' })).items;
      expect(byCreatedAsc.map((item) => item.id)).toEqual([listedA.id, listedB.id]);
      const byCreatedDesc = (await getItems({ acquisition_id: acquisition.id, sort: 'created_at', order: 'desc' })).items;
      expect(byCreatedDesc.map((item) => item.id)).toEqual([listedB.id, listedA.id]);
    });

    const afterItems = (await getItems()).items;
    expect(afterItems.some((item) => item.sku === skuA || item.sku === skuB)).toBe(false);
    expect(afterItems).toHaveLength(beforeItems.length);
    expect(beforeItems.every((item) => afterItems.some((row) => row.id === item.id))).toBe(true);
  });
});
