import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { getItems } from '@/item/item.service.js';
import { platformFromUrl } from '@/listing/listing.schema.js';
import {
  DuplicateListingPlatformError,
  backfillListingFromItem,
  confirmListingEnded,
  createListing,
  endListing,
  markListingSold
} from '@/listing/listing.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { db, uniqueStamp, withRollback } from './helpers/db.js';

describe('listing', () => {
  it('maps hosts to platforms', () => {
    expect(platformFromUrl('https://www.ebay.com/itm/1')).toBe('ebay');
    expect(platformFromUrl('https://shop.example/a')).toBe('other');
  });

  it('backfills, rejects duplicate platforms, and tracks sold/end flows', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Listing ${stamp}`;
    const crossSku = `sku-cross-${stamp}`;

    await withRollback(async (tx) => {
      await createSupplier({ name: canonical });
      const acquisition = await createAcquisition({
        supplier_name: canonical,
        purchase_date: new Date('2026-11-20T15:00:00.000Z'),
        purchase_price: 2,
        freight_cost: 0,
        notes: `listing-${stamp}`
      });

      const crossItem = await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Cross list probe',
        sku: crossSku,
        condition: 'new',
        allocated_cost: '1.00',
        list_price: '15.00',
        listing_url: 'https://www.ebay.com/itm/99',
        status: 'listed'
      });
      const backfilled = await backfillListingFromItem(db, crossItem.id);
      const backfilledItem = (await getItems({ id: crossItem.id })).items[0];
      expect(backfilled?.platform).toBe('ebay');
      expect(backfilled?.status).toBe('active');
      expect(backfilled?.url).toBe('https://www.ebay.com/itm/99');
      expect(backfilledItem?.listing_url).toBe('https://www.ebay.com/itm/99');
      expect(backfilledItem?.listings).toHaveLength(1);

      const second = await createListing({
        item_id: crossItem.id,
        platform: 'poshmark',
        price: 18,
        url: 'https://poshmark.com/listing/abc'
      });
      await expect(
        createListing({
          item_id: crossItem.id,
          platform: 'poshmark',
          price: 18,
          url: 'https://poshmark.com/listing/again'
        })
      ).rejects.toBeInstanceOf(DuplicateListingPlatformError);

      const crossPage = await getItems({ id: crossItem.id, listing_url: 'poshmark.com' });
      expect(second.platform).toBe('poshmark');
      expect(second.status).toBe('active');
      expect(crossPage.total_items).toBe(1);
      expect(crossPage.items[0]?.listing_url).toBe('');
      expect(crossPage.items[0]?.listings).toHaveLength(2);

      const readyItem = await tx.orm.public.Item.create({
        acquisition_id: acquisition.id,
        name: 'Take down probe',
        sku: `sku-down-${stamp}`,
        condition: 'new',
        allocated_cost: '1.00',
        list_price: '12.00',
        status: 'ready_to_list'
      });
      const onlyListing = await createListing({
        item_id: readyItem.id,
        platform: 'depop',
        price: 12,
        url: 'https://www.depop.com/products/coat'
      });
      await endListing(onlyListing.id);
      const takenDownItem = (await getItems({ id: readyItem.id })).items[0];
      expect(takenDownItem?.status).toBe('ready_to_list');
      expect(takenDownItem?.listings).toHaveLength(1);
      expect(takenDownItem?.listings[0]?.status).toBe('ended');
      expect(takenDownItem?.listings[0]?.url).toBe('https://www.depop.com/products/coat');
      expect(takenDownItem?.listings[0]?.price).toBe(12);

      const soldListing = crossPage.items[0]?.listings.find((listing) => listing.platform === 'ebay');
      const sold = soldListing ? await markListingSold(soldListing.id) : null;
      const afterSale = (await getItems({ id: crossItem.id })).items[0];
      const listedOnly = await getItems({ id: crossItem.id, status: 'listed' });
      const withPending = await getItems({ id: crossItem.id, status: 'listed', pending_takedown: 'true' });
      const pending = afterSale?.listings.find((listing) => listing.platform === 'poshmark');
      expect(sold?.status).toBe('sold');
      expect(afterSale?.status).toBe('sold');
      expect(pending?.status).toBe('end_pending');
      expect(listedOnly.total_items).toBe(0);
      expect(withPending.total_items).toBe(1);

      if (pending) await confirmListingEnded(pending.id);
      const afterEnd = (await getItems({ id: crossItem.id })).items[0];
      const ended = afterEnd?.listings.find((listing) => listing.platform === 'poshmark');
      expect(afterEnd?.status).toBe('sold');
      expect(ended?.status).toBe('ended');
      expect(ended?.url).toBe('https://poshmark.com/listing/abc');
    });
  });
});
