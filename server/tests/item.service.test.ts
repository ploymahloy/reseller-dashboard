import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import {
  BatchItemUpdateError,
  getItemQuantities,
  getItems,
  ListedWithoutPriceError,
  ListedWithoutUrlError,
  updateItem,
  updateItems
} from '@/item/item.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { sameUtcDay, uniqueStamp, withRollback } from './helpers/db.js';

describe('item service', () => {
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

  it('updates items singly and in batch with listing rules', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Update ${stamp}`;
    const skuA = `sku-a-${stamp}`;
    const skuB = `sku-b-${stamp}`;

    await withRollback(async (tx) => {
      await createSupplier({ name: canonical });
      const acquisition = await createAcquisition({
        supplier_name: canonical,
        purchase_date: new Date('2026-11-20T15:00:00.000Z'),
        purchase_price: 12.5,
        freight_cost: 0,
        notes: `update-${stamp}`
      });

      const listedA = await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Widget',
        sku: skuA,
        condition: 'used_good',
        allocated_cost: '12.50',
        status: 'purchased'
      });
      const listedB = await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Gadget',
        sku: skuB,
        condition: 'new',
        allocated_cost: '0.00',
        status: 'listed'
      });

      const statusOnly = await updateItem(listedA.id, { status: 'inspecting' });
      expect(statusOnly.id).toBe(listedA.id);
      expect(statusOnly.status).toBe('inspecting');
      expect(statusOnly.allocated_cost).toBe(12.5);

      const repriced = await updateItem(listedA.id, { allocated_cost: 4 });
      expect(repriced.allocated_cost).toBe(4);
      expect(repriced.status).toBe('inspecting');
      expect(repriced.list_price).toBeNull();

      await expect(updateItem(listedA.id, { status: 'listed' })).rejects.toBeInstanceOf(ListedWithoutPriceError);
      await expect(updateItem(listedA.id, { status: 'listed', list_price: 20 })).rejects.toBeInstanceOf(
        ListedWithoutUrlError
      );

      const listedWithPrice = await updateItem(listedA.id, {
        status: 'listed',
        list_price: 20,
        listing_url: 'https://shop.example/a'
      });
      expect(listedWithPrice.status).toBe('listed');
      expect(listedWithPrice.list_price).toBe(20);
      expect(listedWithPrice.listing_url).toBe('https://shop.example/a');
      expect(listedWithPrice.allocated_cost).toBe(4);

      const pricedOnly = await updateItem(listedB.id, { list_price: 9.5, listing_url: 'https://shop.example/b' });
      expect(pricedOnly.id).toBe(listedB.id);
      expect(pricedOnly.list_price).toBe(9.5);
      expect(pricedOnly.listing_url).toBe('https://shop.example/b');
      expect(pricedOnly.allocated_cost).toBe(0);
      expect(pricedOnly.status).toBe('listed');

      const takenDown = await updateItem(listedA.id, { status: 'ready_to_list' });
      expect(takenDown.status).toBe('ready_to_list');
      expect(takenDown.list_price).toBe(20);
      expect(takenDown.listing_url).toBe('https://shop.example/a');
      expect(takenDown.allocated_cost).toBe(4);

      const batchUpdated = await updateItems([
        { id: listedA.id, name: 'Batch Widget', status: 'inspecting' },
        { id: listedB.id, condition: 'like_new', allocated_cost: 1.25 }
      ]);
      expect(batchUpdated).toHaveLength(2);
      expect(batchUpdated[0]?.id).toBe(listedA.id);
      expect(batchUpdated[0]?.name).toBe('Batch Widget');
      expect(batchUpdated[0]?.status).toBe('inspecting');
      expect(batchUpdated[0]?.list_price).toBe(20);
      expect(batchUpdated[1]?.id).toBe(listedB.id);
      expect(batchUpdated[1]?.condition).toBe('like_new');
      expect(batchUpdated[1]?.allocated_cost).toBe(1.25);
      expect(batchUpdated[1]?.list_price).toBe(9.5);

      let batchMissingUrlFailed = false;
      try {
        await updateItems([
          { id: listedA.id, name: 'Should Not Matter' },
          { id: listedB.id, status: 'listed', list_price: 15, listing_url: '' }
        ]);
      } catch (error) {
        batchMissingUrlFailed =
          error instanceof BatchItemUpdateError &&
          error.id === listedB.id &&
          error.cause instanceof ListedWithoutUrlError;
      }
      expect(batchMissingUrlFailed).toBe(true);

      const byUrl = (
        await getItems({ acquisition_id: acquisition.id, listing_url: 'shop.example', sort: 'listing_url', order: 'asc' })
      ).items;
      expect(byUrl.map((item) => item.listing_url)).toEqual(['https://shop.example/a', 'https://shop.example/b']);

      const byPriceAsc = (await getItems({ acquisition_id: acquisition.id, list_price: 0, sort: 'list_price', order: 'asc' }))
        .items;
      expect(byPriceAsc.map((item) => item.sku)).toEqual([skuB, skuA]);
      const byPriceDesc = (
        await getItems({ acquisition_id: acquisition.id, list_price: 0, sort: 'list_price', order: 'desc' })
      ).items;
      expect(byPriceDesc.map((item) => item.sku)).toEqual([skuA, skuB]);

      const pricedPage = await getItems({
        acquisition_id: acquisition.id,
        list_price_max: 10,
        page: 1,
        page_size: 1
      });
      expect(pricedPage.items).toHaveLength(1);
      expect(pricedPage.items[0]?.sku).toBe(skuB);
      expect(pricedPage.items[0]?.list_price).toBe(9.5);
      expect(pricedPage.highest_list_price).toBe(20);
      expect(pricedPage.total_items).toBe(1);

      await tx.execute(tx.raw.sql`SAVEPOINT negative_list_price`.affectedCount().build());
      try {
        await updateItem(listedB.id, { list_price: -1 });
        throw new Error('negative list price update succeeded');
      } catch (error) {
        if (error instanceof Error && error.message === 'negative list price update succeeded') throw error;
        expect(SqlQueryError.is(error) && error.sqlState === '23514').toBe(true);
        await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT negative_list_price`.affectedCount().build());
      }
    });
  });
});
