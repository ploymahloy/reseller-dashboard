import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { createListing, updateListing } from '@/listing/listing.service.js';
import { saveConnection } from '@/marketplace/connection.service.js';
import { fetchHttp } from '@/marketplace/http.js';
import {
  ebayAuthorizeUrl,
  etsyAuthorizeUrl,
  exchangeEbayCode,
  exchangeEtsyCode,
  takeState
} from '@/marketplace/oauth.js';
import { pollSales } from '@/marketplace/sales.poller.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { startMarketplaceStub } from '../helpers/MarketplaceStub.js';
import { apiRequest, cookieHeader, createTestApp, withTestServer } from '../helpers/http.js';

type AcquisitionPage = {
  acquisitions: Array<{ id: number; supplier_name: string }>;
};

const registerAndLogin = async (baseUrl: string, stamp: string, label: string) => {
  const email = `${label}-${stamp}@example.com`;
  const created = await apiRequest(baseUrl, 'POST', '/users', {
    email,
    password: 'correct-horse',
    business_name: `${label} ${stamp}`
  }, { cookie: '' });
  expect(created.status).toBe(201);

  const login = await apiRequest(baseUrl, 'POST', '/session', {
    email,
    password: 'correct-horse'
  }, { cookie: '' });
  expect(login.status).toBe(200);
  const cookie = cookieHeader(login.headers.get('set-cookie'));
  expect(cookie).toBeTruthy();
  return cookie ?? '';
};

describe('tenancy API', () => {
  it('keeps suppliers and acquisitions inside the signed-in business', async () => {
    const stamp = uniqueStamp();
    const supplier = `Shared Name ${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const cookieA = await registerAndLogin(baseUrl, stamp, 'alpha');
        const cookieB = await registerAndLogin(baseUrl, stamp, 'beta');

        const createdA = await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier }, { cookie: cookieA });
        expect(createdA.status).toBe(201);

        const listedB = await apiRequest(baseUrl, 'GET', '/suppliers', undefined, { cookie: cookieB });
        expect(listedB.status).toBe(200);
        expect(listedB.json).not.toEqual(expect.arrayContaining([supplier]));

        const createdB = await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier }, { cookie: cookieB });
        expect(createdB.status).toBe(201);

        const duplicateA = await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier }, { cookie: cookieA });
        expect(duplicateA.status).toBe(409);

        const acquisitionA = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-12-01T15:00:00.000Z',
          purchase_price: 20,
          freight_cost: 0,
          notes: `tenancy-a-${stamp}`
        }, { cookie: cookieA });
        expect(acquisitionA.status).toBe(201);
        const acquisitionId = (acquisitionA.json satisfies { id: number }).id;

        const listedAcquisitionsB = await apiRequest(baseUrl, 'GET', '/acquisitions', undefined, { cookie: cookieB });
        expect(listedAcquisitionsB.status).toBe(200);
        expect(
          (listedAcquisitionsB.json satisfies AcquisitionPage).acquisitions.map((row) => row.id)
        ).not.toEqual(expect.arrayContaining([acquisitionId]));

        const foreign = await apiRequest(
          baseUrl,
          'GET',
          `/acquisitions?id=${acquisitionId}`,
          undefined,
          { cookie: cookieB }
        );
        expect(foreign.status).toBe(404);
      });
    });
  });

  it('keeps items and photos inside the signed-in business', async () => {
    const stamp = uniqueStamp();
    const supplier = `Item Owner ${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const cookieA = await registerAndLogin(baseUrl, stamp, 'item-a');
        const cookieB = await registerAndLogin(baseUrl, stamp, 'item-b');

        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier }, { cookie: cookieA })).status).toBe(201);
        const acquisition = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-12-01T15:00:00.000Z',
          purchase_price: 10,
          freight_cost: 0,
          items: [{ name: `Camera ${stamp}`, sku: `cam-${stamp}`, condition: 'used_good', quantity: 1 }]
        }, { cookie: cookieA });
        expect(acquisition.status).toBe(201);
        const itemId = (acquisition.json satisfies { items: Array<{ id: number }> }).items[0]?.id;
        expect(typeof itemId).toBe('number');

        const listedB = await apiRequest(baseUrl, 'GET', '/items', undefined, { cookie: cookieB });
        expect(listedB.status).toBe(200);
        expect(
          ((listedB.json satisfies { items: Array<{ id: number }> }).items).map((item) => item.id)
        ).not.toEqual(expect.arrayContaining([itemId]));

        const patched = await apiRequest(baseUrl, 'PATCH', `/items/${itemId}`, { status: 'inspecting' }, { cookie: cookieB });
        expect(patched.status).toBe(404);

        const gallery = await apiRequest(baseUrl, 'GET', `/items/${itemId}/images`, undefined, { cookie: cookieB });
        expect(gallery.status).toBe(404);

        const row = await tx.orm.public.Item.where({ id: itemId }).first();
        const acquisitionRow = await tx.orm.public.Acquisition.where({ id: (acquisition.json satisfies { id: number }).id }).first();
        expect(row?.business_id).toBe(acquisitionRow?.business_id);
      });
    });
  });

  it('keeps listings inside the signed-in business', async () => {
    const stamp = uniqueStamp();
    const supplier = `Listing Owner ${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const cookieA = await registerAndLogin(baseUrl, stamp, 'list-a');
        const cookieB = await registerAndLogin(baseUrl, stamp, 'list-b');

        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier }, { cookie: cookieA })).status).toBe(201);
        const acquisition = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-12-01T15:00:00.000Z',
          purchase_price: 10,
          freight_cost: 0,
          items: [{ name: `Lamp ${stamp}`, sku: `lamp-${stamp}`, condition: 'used_good', quantity: 1 }]
        }, { cookie: cookieA });
        expect(acquisition.status).toBe(201);
        const itemId = (acquisition.json satisfies { items: Array<{ id: number }> }).items[0]?.id;
        expect(typeof itemId).toBe('number');

        const created = await apiRequest(baseUrl, 'POST', `/items/${itemId}/listings`, {
          platform: 'poshmark',
          price: 18,
          url: 'https://poshmark.com/listing/tenancy'
        }, { cookie: cookieA });
        expect(created.status).toBe(200);
        const listingId = (created.json satisfies { id: number }).id;

        const foreignCreate = await apiRequest(baseUrl, 'POST', `/items/${itemId}/listings`, {
          platform: 'depop',
          price: 18,
          url: 'https://www.depop.com/products/tenancy'
        }, { cookie: cookieB });
        expect(foreignCreate.status).toBe(404);

        const foreignPatch = await apiRequest(baseUrl, 'PATCH', `/listings/${listingId}`, { price: 9 }, { cookie: cookieB });
        expect(foreignPatch.status).toBe(404);

        const foreignPublish = await apiRequest(baseUrl, 'POST', `/listings/${listingId}/publish`, {}, { cookie: cookieB });
        expect(foreignPublish.status).toBe(404);

        const foreignEnd = await apiRequest(baseUrl, 'POST', `/listings/${listingId}/end`, {}, { cookie: cookieB });
        expect(foreignEnd.status).toBe(404);

        const listing = await tx.orm.public.Listing.where({ id: listingId }).first();
        const item = await tx.orm.public.Item.where({ id: itemId }).first();
        expect(listing?.business_id).toBe(item?.business_id);
      });
    });
  });

  it('keeps marketplace connections and sales inside the signed-in business', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    const stub = await startMarketplaceStub();
    const previousEbay = {
      clientId: process.env['EBAY_CLIENT_ID'],
      clientSecret: process.env['EBAY_CLIENT_SECRET'],
      ruName: process.env['EBAY_RUNAME']
    };
    const previousEtsy = process.env['ETSY_CLIENT_ID'];
    process.env['EBAY_CLIENT_ID'] = 'ebay-client';
    process.env['EBAY_CLIENT_SECRET'] = 'ebay-secret';
    process.env['EBAY_RUNAME'] = 'Reseller-RuName';
    process.env['ETSY_CLIENT_ID'] = 'etsy-key';

    try {
      await withTestServer(app, async (baseUrl) => {
        await withRollback(async () => {
          const cookieA = await registerAndLogin(baseUrl, stamp, 'market-a');
          const cookieB = await registerAndLogin(baseUrl, stamp, 'market-b');

          const startEbay = await apiRequest(baseUrl, 'GET', '/marketplace/ebay/start', undefined, { cookie: cookieA });
          expect(startEbay.status).toBe(200);
          const ebayUrl = (startEbay.json satisfies { url: string }).url;
          const ebayState = new URL(ebayUrl).searchParams.get('state') ?? '';
          const savedEbay = takeState(ebayState, 'ebay');
          expect(savedEbay?.business_id).toBeTypeOf('number');
          const businessA = savedEbay?.business_id;
          expect(typeof businessA).toBe('number');

          const startEtsy = await apiRequest(baseUrl, 'GET', '/marketplace/etsy/start', undefined, { cookie: cookieA });
          expect(startEtsy.status).toBe(200);
          const etsyUrl = (startEtsy.json satisfies { url: string }).url;
          const etsyState = new URL(etsyUrl).searchParams.get('state') ?? '';
          const savedEtsy = takeState(etsyState, 'etsy');
          expect(savedEtsy?.business_id).toBe(businessA);
          expect(savedEtsy?.verifier).toBeTruthy();

          await exchangeEbayCode(
            businessA!,
            { clientId: 'ebay-client', clientSecret: 'ebay-secret', ruName: 'Reseller-RuName', sandbox: true },
            'good',
            fetchHttp,
            `${stub.url}/identity/v1/oauth2/token`
          );
          await exchangeEtsyCode(
            businessA!,
            { clientId: 'etsy-key', redirectUri: `${stub.url}/marketplace/etsy/callback` },
            'good',
            savedEtsy?.verifier ?? 'verifier',
            fetchHttp,
            `${stub.url}/oauth/token`
          );
          await saveConnection({
            business_id: businessA!,
            platform: 'whatnot',
            access_token: 'whatnot-a'
          });

          const startEbayB = await apiRequest(baseUrl, 'GET', '/marketplace/ebay/start', undefined, { cookie: cookieB });
          const ebayStateB = new URL((startEbayB.json satisfies { url: string }).url).searchParams.get('state') ?? '';
          const savedEbayB = takeState(ebayStateB, 'ebay');
          const businessB = savedEbayB?.business_id;
          expect(businessB).not.toBe(businessA);
          await exchangeEbayCode(
            businessB!,
            { clientId: 'ebay-client', clientSecret: 'ebay-secret', ruName: 'Reseller-RuName', sandbox: true },
            'good',
            fetchHttp,
            `${stub.url}/identity/v1/oauth2/token`
          );

          const marketA = await apiRequest(baseUrl, 'GET', '/marketplace', undefined, { cookie: cookieA });
          const marketB = await apiRequest(baseUrl, 'GET', '/marketplace', undefined, { cookie: cookieB });
          expect(marketA.status).toBe(200);
          expect(marketB.status).toBe(200);
          const connectionsA = (marketA.json satisfies { connections: Array<{ platform: string; connected: boolean }> }).connections;
          const connectionsB = (marketB.json satisfies { connections: Array<{ platform: string; connected: boolean }> }).connections;
          expect(connectionsA.find((row) => row.platform === 'ebay')?.connected).toBe(true);
          expect(connectionsA.find((row) => row.platform === 'etsy')?.connected).toBe(true);
          expect(connectionsA.find((row) => row.platform === 'whatnot')?.connected).toBe(true);
          expect(connectionsB.find((row) => row.platform === 'ebay')?.connected).toBe(true);
          expect(connectionsB.find((row) => row.platform === 'etsy')?.connected).toBe(false);
          expect(connectionsB.find((row) => row.platform === 'whatnot')?.connected).toBe(false);

          await saveConnection({
            business_id: businessA!,
            platform: 'ebay',
            access_token: 'ebay-access-2',
            refresh_token: 'ebay-refresh-2',
            settings: {
              ebay: {
                fulfillment_policy_id: 'ful',
                payment_policy_id: 'pay',
                return_policy_id: 'ret',
                merchant_location_key: 'home'
              }
            }
          });
          expect((await apiRequest(baseUrl, 'DELETE', '/marketplace/ebay', undefined, { cookie: cookieB })).status).toBe(200);

          await createSupplier(businessA!, { name: `Sale A ${stamp}` });
          await createSupplier(businessB!, { name: `Sale B ${stamp}` });
          const acquisitionA = await createAcquisition(businessA!, {
            supplier_name: `Sale A ${stamp}`,
            purchase_date: new Date('2026-12-01T15:00:00.000Z'),
            purchase_price: 5,
            freight_cost: 0,
            items: [{ name: `Sold A ${stamp}`, sku: `sold-a-${stamp}`, condition: 'used_good', quantity: 1 }]
          });
          const acquisitionB = await createAcquisition(businessB!, {
            supplier_name: `Sale B ${stamp}`,
            purchase_date: new Date('2026-12-01T15:00:00.000Z'),
            purchase_price: 5,
            freight_cost: 0,
            items: [{ name: `Sold B ${stamp}`, sku: `sold-b-${stamp}`, condition: 'used_good', quantity: 1 }]
          });
          const itemA = acquisitionA.items[0];
          const itemB = acquisitionB.items[0];
          expect(itemA && itemB).toBeTruthy();
          const listingA = await createListing(businessA!, {
            item_id: itemA!.id,
            platform: 'ebay',
            price: 20,
            url: '',
            category_id: '177'
          });
          const listingB = await createListing(businessB!, {
            item_id: itemB!.id,
            platform: 'ebay',
            price: 20,
            url: '',
            category_id: '177'
          });
          await updateListing(businessA!, listingA.id, { status: 'active', url: 'https://www.ebay.com/itm/111', external_id: '111' });
          await updateListing(businessB!, listingB.id, { status: 'active', url: 'https://www.ebay.com/itm/111', external_id: '111' });

          await pollSales(fetchHttp, { ebay: stub.url, etsy: stub.url, whatnot: stub.url });

          const afterA = await apiRequest(baseUrl, 'GET', `/items?id=${itemA!.id}`, undefined, { cookie: cookieA });
          const afterB = await apiRequest(baseUrl, 'GET', `/items?id=${itemB!.id}`, undefined, { cookie: cookieB });
          expect((afterA.json satisfies { items: Array<{ status: string; listings: Array<{ status: string }> }> }).items[0]?.status).toBe('sold');
          expect((afterB.json satisfies { items: Array<{ status: string; listings: Array<{ status: string }> }> }).items[0]?.status).not.toBe('sold');
        });
      });
    } finally {
      if (previousEbay.clientId === undefined) delete process.env['EBAY_CLIENT_ID'];
      else process.env['EBAY_CLIENT_ID'] = previousEbay.clientId;
      if (previousEbay.clientSecret === undefined) delete process.env['EBAY_CLIENT_SECRET'];
      else process.env['EBAY_CLIENT_SECRET'] = previousEbay.clientSecret;
      if (previousEbay.ruName === undefined) delete process.env['EBAY_RUNAME'];
      else process.env['EBAY_RUNAME'] = previousEbay.ruName;
      if (previousEtsy === undefined) delete process.env['ETSY_CLIENT_ID'];
      else process.env['ETSY_CLIENT_ID'] = previousEtsy;
      await stub.close();
    }
  });
});

