import { describe, expect, it } from 'vitest';

import { bindTenant } from '@/auth/tenant.js';
import { backfillListingFromItem, endListing } from '@/listing/listing.service.js';

import { db, uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Listing = { id: number; platform: string; status: string; url: string; price: number };
type Item = {
  id: number;
  status: string;
  listing_url: string;
  listings: Listing[];
};
type ItemPage = { total_items: number; items: Item[] };

describe('listing API', () => {
  it('backfills, rejects duplicate platforms, and tracks sold/end flows over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Listing ${stamp}`;
    const crossSku = `sku-cross-${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: canonical,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 2,
          freight_cost: 0,
          notes: `listing-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };

        const crossItem = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Cross list probe',
          sku: crossSku,
          condition: 'new',
          allocated_cost: '1.00',
          list_price: '15.00',
          listing_url: 'https://www.ebay.com/itm/99',
          status: 'listed'
        }));
        // No HTTP backfill route — seed listing row via service, assert through GET /items.
        const backfilled = await backfillListingFromItem(db, getSuiteBusinessId(), crossItem.id);
        const backfilledItem = (
          await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: crossItem.id })}`)
        ).json satisfies ItemPage;
        expect(backfilled?.platform).toBe('ebay');
        expect(backfilled?.status).toBe('active');
        expect(backfilled?.url).toBe('https://www.ebay.com/itm/99');
        expect(backfilledItem.items[0]?.listing_url).toBe('https://www.ebay.com/itm/99');
        expect(backfilledItem.items[0]?.listings).toHaveLength(1);

        const second = await apiRequest(baseUrl, 'POST', `/items/${crossItem.id}/listings`, {
          platform: 'poshmark',
          price: 18,
          url: 'https://poshmark.com/listing/abc'
        });
        expect(second.status).toBe(200);
        expect(second.json).toMatchObject({ platform: 'poshmark', status: 'active' });

        const duplicate = await apiRequest(baseUrl, 'POST', `/items/${crossItem.id}/listings`, {
          platform: 'poshmark',
          price: 18,
          url: 'https://poshmark.com/listing/again'
        });
        expect(duplicate.status).toBe(409);

        const crossPage = (
          await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: crossItem.id, listing_url: 'poshmark.com' })}`)
        ).json satisfies ItemPage;
        expect(crossPage.total_items).toBe(1);
        expect(crossPage.items[0]?.listing_url).toBe('');
        expect(crossPage.items[0]?.listings).toHaveLength(2);

        const readyItem = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Take down probe',
          sku: `sku-down-${stamp}`,
          condition: 'new',
          allocated_cost: '1.00',
          list_price: '12.00',
          status: 'ready_to_list'
        }));
        const onlyListing = await apiRequest(baseUrl, 'POST', `/items/${readyItem.id}/listings`, {
          platform: 'depop',
          price: 12,
          url: 'https://www.depop.com/products/coat'
        });
        expect(onlyListing.status).toBe(200);
        // Local end (not marketplace withdraw) has no dedicated HTTP route.
        await endListing(getSuiteBusinessId(), (onlyListing.json satisfies Listing).id);
        const takenDownItem = (
          (await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: readyItem.id })}`)).json satisfies ItemPage
        ).items[0];
        expect(takenDownItem?.status).toBe('ready_to_list');
        expect(takenDownItem?.listings).toHaveLength(1);
        expect(takenDownItem?.listings[0]?.status).toBe('ended');
        expect(takenDownItem?.listings[0]?.url).toBe('https://www.depop.com/products/coat');
        expect(takenDownItem?.listings[0]?.price).toBe(12);

        const soldListing = crossPage.items[0]?.listings.find((listing) => listing.platform === 'ebay');
        expect(soldListing).toBeTruthy();
        const sold = await apiRequest(baseUrl, 'POST', `/listings/${soldListing!.id}/sold`, { sold_price: 15 });
        expect(sold.status).toBe(200);
        expect(sold.json).toMatchObject({ status: 'sold' });

        const afterSale = (
          (await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: crossItem.id })}`)).json satisfies ItemPage
        ).items[0];
        const listedOnly = (
          await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: crossItem.id, status: 'listed' })}`)
        ).json satisfies ItemPage;
        const withPending = (
          await apiRequest(
            baseUrl,
            'GET',
            `/items${toQuery({ id: crossItem.id, status: 'listed', pending_takedown: 'true' })}`
          )
        ).json satisfies ItemPage;
        const pending = afterSale?.listings.find((listing) => listing.platform === 'poshmark');
        expect(afterSale?.status).toBe('sold');
        expect(pending?.status).toBe('end_pending');
        expect(listedOnly.total_items).toBe(0);
        expect(withPending.total_items).toBe(1);

        if (pending) {
          expect((await apiRequest(baseUrl, 'POST', `/listings/${pending.id}/confirm`)).status).toBe(200);
        }
        const afterEnd = (
          (await apiRequest(baseUrl, 'GET', `/items${toQuery({ id: crossItem.id })}`)).json satisfies ItemPage
        ).items[0];
        const ended = afterEnd?.listings.find((listing) => listing.platform === 'poshmark');
        expect(afterEnd?.status).toBe('sold');
        expect(ended?.status).toBe('ended');
        expect(ended?.url).toBe('https://poshmark.com/listing/abc');
      });
    });
  });
});
