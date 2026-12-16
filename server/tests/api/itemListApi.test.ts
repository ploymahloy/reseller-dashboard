import { describe, expect, it } from 'vitest';

import { bindTenant } from '@/auth/tenant.js';

import { sameUtcDay, uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Item = {
  id: number;
  sku: string;
  name: string;
  status: string;
  condition: string;
  acquisition_id: number;
  allocated_cost: number;
  list_price: number | null;
  listing_url: string;
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
};

type ItemPage = {
  page: number;
  page_size: number;
  total_items: number;
  items: Item[];
  highest_allocated_cost?: number;
  highest_list_price?: number;
  available_statuses?: string[];
  available_conditions?: string[];
};

const getItems = async (baseUrl: string, filter: Record<string, string | number | Date | undefined> = {}) => {
  const response = await apiRequest(baseUrl, 'GET', `/items${toQuery(filter)}`);
  expect(response.status).toBe(200);
  return response.json satisfies ItemPage;
};

describe('item list API', () => {
  it('filters, sorts, pages, and aggregates items over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Items ${stamp}`;
    const skuA = `sku-a-${stamp}`;
    const skuB = `sku-b-${stamp}`;
    const skuFragment = `a-${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      const beforeItems = (await getItems(baseUrl)).items;

      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: canonical,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 12.5,
          freight_cost: 0,
          notes: `items-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };

        await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Widget',
          sku: skuA,
          condition: 'used_good',
          allocated_cost: '12.50',
          status: 'purchased'
        }));
        await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Gadget',
          sku: skuB,
          condition: 'new',
          allocated_cost: '0.00',
          status: 'listed'
        }));
const listed = (await getItems(baseUrl)).items;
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

      expect((await getItems(baseUrl, { id: listedA.id })).items.map((item) => item.sku)).toEqual([skuA]);

      const byAcquisition = (await getItems(baseUrl, { acquisition_id: acquisition.id })).items;
      expect(byAcquisition).toHaveLength(2);
      expect(byAcquisition.every((item) => item.acquisition_id === acquisition.id)).toBe(true);
      expect(byAcquisition.some((item) => item.sku === skuA)).toBe(true);
      expect(byAcquisition.some((item) => item.sku === skuB)).toBe(true);

      const byName = (await getItems(baseUrl, { name: 'wid' })).items;
      expect(byName.some((item) => item.sku === skuA)).toBe(true);
      expect(byName.some((item) => item.sku === skuB)).toBe(false);
      expect(byName.every((item) => item.name.toLowerCase().includes('wid'))).toBe(true);

      const bySku = (await getItems(baseUrl, { sku: skuFragment })).items;
      expect(bySku.some((item) => item.sku === skuA)).toBe(true);
      expect(bySku.some((item) => item.sku === skuB)).toBe(false);
      expect(bySku.every((item) => item.sku.includes(skuFragment))).toBe(true);

      const byCondition = (await getItems(baseUrl, { condition: 'used_good' })).items;
      expect(byCondition.some((item) => item.sku === skuA)).toBe(true);
      expect(byCondition.some((item) => item.sku === skuB)).toBe(false);
      expect(byCondition.every((item) => item.condition === 'used_good')).toBe(true);

      const byCost = (await getItems(baseUrl, { allocated_cost: 12.5 })).items;
      expect(byCost.some((item) => item.sku === skuA)).toBe(true);
      expect(byCost.some((item) => item.sku === skuB)).toBe(false);
      expect(byCost.every((item) => item.allocated_cost >= 12.5)).toBe(true);

      const byCostRange = (await getItems(baseUrl, { allocated_cost: 0, allocated_cost_max: 0 })).items;
      expect(byCostRange.some((item) => item.sku === skuB)).toBe(true);
      expect(byCostRange.some((item) => item.sku === skuA)).toBe(false);
      expect(byCostRange.every((item) => item.allocated_cost <= 0)).toBe(true);

      const byStatus = (await getItems(baseUrl, { status: 'purchased' })).items;
      expect(byStatus.some((item) => item.sku === skuA)).toBe(true);
      expect(byStatus.some((item) => item.sku === skuB)).toBe(false);
      expect(byStatus.every((item) => item.status === 'purchased')).toBe(true);

      const byCreated = (await getItems(baseUrl, { created_at: listedA.created_at })).items;
      expect(byCreated.some((item) => item.sku === skuA)).toBe(true);
      expect(byCreated.some((item) => item.sku === skuB)).toBe(true);
      expect(byCreated.every((item) => sameUtcDay(new Date(item.created_at), new Date(listedA.created_at)))).toBe(true);

      const byUpdated = (await getItems(baseUrl, { updated_at: listedA.updated_at })).items;
      expect(byUpdated.some((item) => item.sku === skuA)).toBe(true);
      expect(byUpdated.some((item) => item.sku === skuB)).toBe(true);
      expect(byUpdated.every((item) => sameUtcDay(new Date(item.updated_at), new Date(listedA.updated_at)))).toBe(true);

      const firstId = Math.min(listedA.id, listedB.id);
      const secondId = Math.max(listedA.id, listedB.id);
      const firstPage = await getItems(baseUrl, { acquisition_id: acquisition.id, page: 1, page_size: 1 });
      expect(firstPage.page).toBe(1);
      expect(firstPage.page_size).toBe(1);
      expect(firstPage.total_items).toBe(2);
      expect(firstPage.items).toHaveLength(1);
      expect(firstPage.items[0]?.id).toBe(firstId);

      const secondPage = await getItems(baseUrl, { acquisition_id: acquisition.id, page: 2, page_size: 1 });
      expect(secondPage.page).toBe(2);
      expect(secondPage.page_size).toBe(1);
      expect(secondPage.total_items).toBe(2);
      expect(secondPage.items).toHaveLength(1);
      expect(secondPage.items[0]?.id).toBe(secondId);

      const emptyPage = await getItems(baseUrl, { acquisition_id: acquisition.id, page: 3, page_size: 1 });
      expect(emptyPage.total_items).toBe(2);
      expect(emptyPage.items).toHaveLength(0);

      const defaultedPage = await getItems(baseUrl, { acquisition_id: acquisition.id, page_size: 1 });
      expect(defaultedPage.page).toBe(1);
      expect(defaultedPage.items).toHaveLength(1);
      expect(defaultedPage.items[0]?.id).toBe(firstId);

      const byCostAsc = (await getItems(baseUrl, { acquisition_id: acquisition.id, sort: 'allocated_cost', order: 'asc' })).items;
      expect(byCostAsc.map((item) => item.sku)).toEqual([skuB, skuA]);
      const byCostDesc = (await getItems(baseUrl, { acquisition_id: acquisition.id, sort: 'allocated_cost', order: 'desc' })).items;
      expect(byCostDesc.map((item) => item.sku)).toEqual([skuA, skuB]);

      const costPage = await getItems(baseUrl, {
        acquisition_id: acquisition.id,
        sort: 'allocated_cost',
        order: 'desc',
        page: 1,
        page_size: 1
      });
      expect(costPage.total_items).toBe(2);
      expect(costPage.items).toHaveLength(1);
      expect(costPage.items[0]?.sku).toBe(skuA);

      const cheapPage = await getItems(baseUrl, {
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

      const namedOptions = await getItems(baseUrl, { acquisition_id: acquisition.id, name: 'Widget' });
      expect(namedOptions.items).toHaveLength(1);
      expect(namedOptions.items[0]?.sku).toBe(skuA);
      expect(namedOptions.available_statuses).toEqual(['purchased']);
      expect(namedOptions.available_conditions).toEqual(['used_good']);

      const cappedCost = await getItems(baseUrl, {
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

      const byCreatedAsc = (await getItems(baseUrl, { acquisition_id: acquisition.id, sort: 'created_at' })).items;
      expect(byCreatedAsc.map((item) => item.id)).toEqual([listedA.id, listedB.id]);
      const byCreatedDesc = (await getItems(baseUrl, { acquisition_id: acquisition.id, sort: 'created_at', order: 'desc' })).items;
      expect(byCreatedDesc.map((item) => item.id)).toEqual([listedB.id, listedA.id]);
      });

      const afterItems = (await getItems(baseUrl)).items;
      expect(afterItems.some((item) => item.sku === skuA || item.sku === skuB)).toBe(false);
      expect(afterItems).toHaveLength(beforeItems.length);
      expect(beforeItems.every((item) => afterItems.some((row) => row.id === item.id))).toBe(true);
    });
  });

  it('returns thumbnail_url from the first item image', async () => {
    const stamp = uniqueStamp();
    const supplier = `Thumb Supplier ${stamp}`;
    const skuBare = `sku-bare-${stamp}`;
    const skuImaged = `sku-img-${stamp}`;
    const firstUrl = `https://images.example/${stamp}/first.jpg`;
    const secondUrl = `https://images.example/${stamp}/second.jpg`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 10,
          freight_cost: 0,
          notes: `thumbs-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };

        const bare = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Bare',
          sku: skuBare,
          condition: 'new',
          allocated_cost: '5.00',
          status: 'listed'
        }));
        const imaged = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Imaged',
          sku: skuImaged,
          condition: 'new',
          allocated_cost: '5.00',
          status: 'listed'
        }));
        await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.ItemImage.create({
          business_id: getSuiteBusinessId(),
          item_id: imaged.id,
          url: firstUrl,
          position: 0
        }));
        await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.ItemImage.create({
          business_id: getSuiteBusinessId(),
          item_id: imaged.id,
          url: secondUrl,
          position: 1
        }));

        const page = await getItems(baseUrl, { acquisition_id: acquisition.id });
        const bareItem = page.items.find((item) => item.id === bare.id);
        const imagedItem = page.items.find((item) => item.id === imaged.id);
        expect(bareItem?.thumbnail_url).toBeNull();
        expect(imagedItem?.thumbnail_url).toBe(firstUrl);
      });
    });
  });

  it('sorts listed items by earliest listing date over HTTP', async () => {
    const stamp = uniqueStamp();
    const supplier = `Date Listed ${stamp}`;
    const skuEarly = `sku-early-${stamp}`;
    const skuMid = `sku-mid-${stamp}`;
    const skuLate = `sku-late-${stamp}`;
    const skuBare = `sku-bare-date-${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 12,
          freight_cost: 0,
          notes: `date-listed-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };

        const createListed = (name: string, sku: string) => bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name,
          sku,
          condition: 'new',
          allocated_cost: '4.00',
          list_price: '10.00',
          status: 'listed'
        }));

        const early = await createListed('Cross listed first', skuEarly);
        const mid = await createListed('Listed second', skuMid);
        const late = await createListed('Listed third', skuLate);
        const bare = await createListed('No listing date', skuBare);

        const earlyEbay = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Listing.create({
          business_id: getSuiteBusinessId(),
          item_id: early.id,
          platform: 'ebay',
          status: 'active',
          price: '10.00',
          url: `https://www.ebay.com/itm/${stamp}-early`
        }));
        const earlyPosh = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Listing.create({
          business_id: getSuiteBusinessId(),
          item_id: early.id,
          platform: 'poshmark',
          status: 'active',
          price: '11.00',
          url: `https://poshmark.com/listing/${stamp}-early`
        }));
        const midListing = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Listing.create({
          business_id: getSuiteBusinessId(),
          item_id: mid.id,
          platform: 'ebay',
          status: 'active',
          price: '10.00',
          url: `https://www.ebay.com/itm/${stamp}-mid`
        }));
        const lateListing = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Listing.create({
          business_id: getSuiteBusinessId(),
          item_id: late.id,
          platform: 'ebay',
          status: 'active',
          price: '10.00',
          url: `https://www.ebay.com/itm/${stamp}-late`
        }));

        expect((await tx.orm.public.Listing.where({ id: earlyEbay.id }).update({
          created_at: new Date('2026-01-01T12:00:00.000Z')
        }))?.id).toBe(earlyEbay.id);
        expect((await tx.orm.public.Listing.where({ id: earlyPosh.id }).update({
          created_at: new Date('2026-01-04T12:00:00.000Z')
        }))?.id).toBe(earlyPosh.id);
        expect((await tx.orm.public.Listing.where({ id: midListing.id }).update({
          created_at: new Date('2026-01-02T12:00:00.000Z')
        }))?.id).toBe(midListing.id);
        expect((await tx.orm.public.Listing.where({ id: lateListing.id }).update({
          created_at: new Date('2026-01-03T12:00:00.000Z')
        }))?.id).toBe(lateListing.id);

        const dated = {
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          status: 'listed',
          sort: 'date_listed'
        };

        const byDateAsc = (await getItems(baseUrl, { ...dated, order: 'asc' })).items;
        expect(byDateAsc.map((item) => item.sku)).toEqual([skuEarly, skuMid, skuLate, skuBare]);

        const byDateDesc = (await getItems(baseUrl, { ...dated, order: 'desc' })).items;
        expect(byDateDesc.map((item) => item.sku)).toEqual([skuLate, skuMid, skuEarly, skuBare]);

        const firstAsc = await getItems(baseUrl, { ...dated, order: 'asc', page: 1, page_size: 1 });
        expect(firstAsc.total_items).toBe(4);
        expect(firstAsc.items).toHaveLength(1);
        expect(firstAsc.items[0]?.sku).toBe(skuEarly);

        const firstDesc = await getItems(baseUrl, { ...dated, order: 'desc', page: 1, page_size: 1 });
        expect(firstDesc.items[0]?.sku).toBe(skuLate);

        const secondAsc = await getItems(baseUrl, { ...dated, order: 'asc', page: 2, page_size: 1 });
        expect(secondAsc.items[0]?.sku).toBe(skuMid);
      });
    });
  });
});
