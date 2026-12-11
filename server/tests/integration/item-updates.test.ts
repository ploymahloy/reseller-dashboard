import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import {
  BatchItemUpdateError,
  getItems,
  ListedWithoutPriceError,
  ListedWithoutUrlError,
  updateItem,
  updateItems
} from '@/item/item.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';

describe('item updates', () => {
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
