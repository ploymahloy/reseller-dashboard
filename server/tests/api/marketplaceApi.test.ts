import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { appendUploadedImage, replaceItemImages } from '@/item/image.service.js';
import { getItems } from '@/item/item.service.js';
import { createListing, endListing, updateListing } from '@/listing/listing.service.js';
import {
  disconnectMarketplace,
  getConnection,
  saveConnection,
  updateConnectionSettings
} from '@/marketplace/connection.service.js';
import { fetchHttp } from '@/marketplace/http.js';
import { acceptWhatnotToken, exchangeEbayCode, exchangeEtsyCode } from '@/marketplace/oauth.js';
import { PublishBlockedError, endOnMarketplace, publishListing, retryListing } from '@/marketplace/publish.js';
import { pollSales } from '@/marketplace/sales.poller.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { startMarketplaceStub } from '../helpers/marketplaceStub.js';

describe('marketplace API', () => {
  it('connects, publishes, retries ends, and polls sales', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Market ${stamp}`;
    const stub = await startMarketplaceStub();

    try {
      await withRollback(async (tx) => {
        await createSupplier({ name: canonical });
        const acquisition = await createAcquisition({
          supplier_name: canonical,
          purchase_date: new Date('2026-11-20T15:00:00.000Z'),
          purchase_price: 5,
          freight_cost: 0,
          notes: `market-${stamp}`
        });

        const ebayConfig = {
          clientId: 'ebay-client',
          clientSecret: 'ebay-secret',
          ruName: 'Reseller-RuName',
          sandbox: true
        };
        const etsyConfig = { clientId: 'etsy-key', redirectUri: `${stub.url}/marketplace/etsy/callback` };
        const origins = { ebay: stub.url, etsy: stub.url, whatnot: stub.url };

        await exchangeEbayCode(ebayConfig, 'good', fetchHttp, `${stub.url}/identity/v1/oauth2/token`);
        const firstEbay = await getConnection('ebay');
        await exchangeEbayCode(ebayConfig, 'again', fetchHttp, `${stub.url}/identity/v1/oauth2/token`);
        const replacedEbay = await getConnection('ebay');
        expect(firstEbay?.refresh_token).toBe('ebay-refresh-2');
        expect(replacedEbay?.refresh_token).toBe('ebay-refresh-2');
        expect(replacedEbay?.access_token).toBe('ebay-access-2');

        await expect(exchangeEtsyCode(etsyConfig, 'bad', 'verifier', fetchHttp, `${stub.url}/oauth/token`)).rejects.toThrow();
        const ebayAfterEtsyFailure = await getConnection('ebay');
        await exchangeEtsyCode(etsyConfig, 'good', 'verifier', fetchHttp, `${stub.url}/oauth/token`);
        const etsyConnection = await getConnection('etsy');
        expect(ebayAfterEtsyFailure?.access_token).toBe('ebay-access-2');
        expect(etsyConnection?.external_account_id).toBe('44');

        await expect(acceptWhatnotToken('bad-token', fetchHttp, stub.url)).rejects.toThrow();
        await acceptWhatnotToken('good-token', fetchHttp, stub.url);
        await disconnectMarketplace('whatnot');
        expect(await getConnection('whatnot')).toBeNull();
        expect(await getConnection('ebay')).not.toBeNull();
        expect(await getConnection('etsy')).not.toBeNull();

        const marketItem = await tx.orm.public.Item.create({
          acquisition_id: acquisition.id,
          name: 'Camera',
          sku: `sku-market-${stamp}`,
          condition: 'used_good',
          allocated_cost: '5.00',
          list_price: '40.00',
          status: 'ready_to_list'
        });
        await expect(replaceItemImages(marketItem.id, ['http://images.example/camera.jpg'])).rejects.toThrow();
        const images = await replaceItemImages(marketItem.id, ['https://images.example/camera.jpg']);
        expect(images[0]).toBe('https://images.example/camera.jpg');

        await saveConnection({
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
        await updateConnectionSettings('etsy', { etsy: { shop_id: '44', shipping_profile_id: '77' } });
        await saveConnection({
          platform: 'whatnot',
          access_token: 'good-token',
          settings: {
            whatnot: { weight: 8, weight_unit: 'ounce', length: 6, width: 4, height: 2, dimension_unit: 'inch' }
          }
        });
        const savedDefaults = await getConnection('ebay');
        expect(savedDefaults?.settings.ebay?.merchant_location_key).toBe('home');

        const bareItem = await tx.orm.public.Item.create({
          acquisition_id: acquisition.id,
          name: 'Bare',
          sku: `sku-bare-${stamp}`,
          condition: 'new',
          allocated_cost: '1.00',
          list_price: '10.00',
          status: 'ready_to_list'
        });
        const bareListing = await createListing({
          item_id: bareItem.id,
          platform: 'ebay',
          price: 10,
          url: '',
          category_id: '123'
        });
        await expect(publishListing(bareListing.id, fetchHttp, origins)).rejects.toThrow();
        const bareAfter = (await getItems({ id: bareItem.id })).items[0]?.listings[0];
        expect(bareAfter?.status).toBe('draft');
        expect(bareAfter?.last_error?.includes('image')).toBe(true);

        const pasted = await createListing({
          item_id: marketItem.id,
          platform: 'ebay',
          price: 40,
          url: 'https://www.ebay.com/itm/manual'
        });
        await expect(publishListing(pasted.id, fetchHttp, origins)).rejects.toBeInstanceOf(PublishBlockedError);
        const pastedAfter = (await getItems({ id: marketItem.id })).items[0]?.listings.find(
          (listing) => listing.id === pasted.id
        );
        expect(pastedAfter?.url).toBe('https://www.ebay.com/itm/manual');
        expect(pastedAfter?.external_id).toBeNull();

        await endListing(pasted.id);
        await updateListing(pasted.id, {
          url: '',
          status: 'draft',
          category_id: '177',
          details: { aspects: [{ name: 'Brand', value: 'Canon' }] }
        });
        const publishedEbay = await publishListing(pasted.id, fetchHttp, origins);
        expect(publishedEbay.status).toBe('active');
        expect(publishedEbay.external_id).toBe('111');
        expect(publishedEbay.url.endsWith('/itm/111')).toBe(true);
        expect(publishedEbay.details.offer_id).toBe('off-1');

        const etsyListing = await createListing({
          item_id: marketItem.id,
          platform: 'etsy',
          price: 42,
          url: '',
          category_id: '9'
        });
        const publishedEtsy = await publishListing(etsyListing.id, fetchHttp, origins);
        const whatnotListing = await createListing({
          item_id: marketItem.id,
          platform: 'whatnot',
          price: 44,
          url: '',
          category_id: '42'
        });
        const publishedWhatnot = await publishListing(whatnotListing.id, fetchHttp, origins);
        await createListing({
          item_id: marketItem.id,
          platform: 'poshmark',
          price: 39,
          url: 'https://poshmark.com/listing/camera'
        });
        expect(publishedEtsy.external_id).toBe('55');
        expect(publishedEtsy.status).toBe('active');
        expect(publishedWhatnot.external_id).toBe('wn-prod');
        expect(publishedWhatnot.url.includes('wn-prod')).toBe(true);

        const retryItem = await tx.orm.public.Item.create({
          acquisition_id: acquisition.id,
          name: 'Retry camera',
          sku: `sku-retry-${stamp}`,
          condition: 'used_good',
          allocated_cost: '5.00',
          list_price: '20.00',
          status: 'ready_to_list'
        });
        await replaceItemImages(retryItem.id, ['https://images.example/retry.jpg']);
        const retryListingRow = await createListing({
          item_id: retryItem.id,
          platform: 'ebay',
          price: 20,
          url: '',
          category_id: '177'
        });
        await publishListing(retryListingRow.id, fetchHttp, origins);
        await expect(endOnMarketplace(retryListingRow.id, fetchHttp, origins)).rejects.toThrow();
        const retryAfterFail = (await getItems({ id: retryItem.id })).items[0]?.listings[0];
        const retried = await retryListing(retryListingRow.id, fetchHttp, origins);
        expect(retryAfterFail?.status).toBe('end_pending');
        expect((retryAfterFail?.last_error?.length ?? 0) > 0).toBe(true);
        expect(retried.status).toBe('ended');

        await pollSales(fetchHttp, origins);
        const afterPoll = (await getItems({ id: marketItem.id })).items[0];
        expect(afterPoll?.status).toBe('sold');
        expect(afterPoll?.listings.find((listing) => listing.platform === 'ebay')?.status).toBe('sold');
        expect(afterPoll?.listings.find((listing) => listing.platform === 'etsy')?.status).toBe('ended');
        expect(afterPoll?.listings.find((listing) => listing.platform === 'whatnot')?.status).toBe('ended');
        expect(afterPoll?.listings.find((listing) => listing.platform === 'poshmark')?.status).toBe('end_pending');

        await pollSales(fetchHttp, origins);
        const afterSecondPoll = (await getItems({ id: marketItem.id })).items[0];
        expect(afterSecondPoll?.listings.filter((listing) => listing.status === 'sold')).toHaveLength(1);
      });
    } finally {
      await stub.close();
    }
  });

  it('publishes uploaded photo URLs to the marketplace', async () => {
    const stamp = uniqueStamp();
    const imageDir = await mkdtemp(join(tmpdir(), 'listing-publish-images-'));
    process.env['IMAGE_DIR'] = imageDir;
    process.env['PUBLIC_API_URL'] = 'http://media.test';
    const stub = await startMarketplaceStub();
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );

    try {
      await withRollback(async (tx) => {
        await createSupplier({ name: `Probe Upload ${stamp}` });
        const acquisition = await createAcquisition({
          supplier_name: `Probe Upload ${stamp}`,
          purchase_date: new Date('2026-11-20T15:00:00.000Z'),
          purchase_price: 5,
          freight_cost: 0,
          notes: `upload-${stamp}`
        });
        await exchangeEbayCode(
          { clientId: 'ebay-client', clientSecret: 'ebay-secret', ruName: 'Reseller-RuName', sandbox: true },
          'good',
          fetchHttp,
          `${stub.url}/identity/v1/oauth2/token`
        );
        await saveConnection({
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

        const item = await tx.orm.public.Item.create({
          acquisition_id: acquisition.id,
          name: 'Uploaded camera',
          sku: `sku-upload-${stamp}`,
          condition: 'used_good',
          allocated_cost: '5.00',
          list_price: '40.00',
          status: 'ready_to_list'
        });
        const gallery = await appendUploadedImage(item.id, png);
        const listing = await createListing({
          item_id: item.id,
          platform: 'ebay',
          price: 40,
          url: '',
          category_id: '177'
        });
        const published = await publishListing(listing.id, fetchHttp, { ebay: stub.url });
        expect(published.status).toBe('active');
        expect(stub.lastInventory()?.product?.imageUrls).toEqual(gallery.urls);
        expect(gallery.urls[0]).toMatch(/^http:\/\/media\.test\/media\/[A-Za-z0-9_-]+\.png$/);
      });
    } finally {
      delete process.env['IMAGE_DIR'];
      delete process.env['PUBLIC_API_URL'];
      await rm(imageDir, { recursive: true, force: true });
      await stub.close();
    }
  });
});
