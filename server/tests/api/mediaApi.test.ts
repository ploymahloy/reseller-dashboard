import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { bindTenant } from '@/auth/tenant.js';
import { writeStoredImage } from '@/item/image.store.js';
import { signMediaUrl } from '@/item/media-signature.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { createTestApp, withTestServer } from '../helpers/http.js';
import { getSuiteBusinessId, getSuiteCookie } from '../helpers/SuiteAuth.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('media API', () => {
  let imageDir = '';

  beforeEach(async () => {
    imageDir = await mkdtemp(join(tmpdir(), 'listing-media-'));
    process.env['IMAGE_DIR'] = imageDir;
  });

  afterEach(async () => {
    delete process.env['IMAGE_DIR'];
    await rm(imageDir, { recursive: true, force: true });
  });

  it('serves a stored photo and rejects missing or unsafe keys', async () => {
    const stored = await writeStoredImage(PNG_1X1);
    const app = createTestApp();
    const stamp = uniqueStamp();
    const businessId = getSuiteBusinessId();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const signedPath = (storageKey: string) => {
          const signed = new URL(signMediaUrl(businessId, storageKey));
          return `${signed.pathname}${signed.search}`;
        };

        const anonymous = await fetch(`${baseUrl}/media/${stored.storageKey}`);
        expect(anonymous.status).toBe(401);

        const signedWithoutRow = await fetch(`${baseUrl}${signedPath(stored.storageKey)}`);
        expect(signedWithoutRow.status).toBe(404);

        const supplier = `Probe Media ${stamp}`;
        await createSupplier(businessId, { name: supplier });
        const acquisition = await createAcquisition(businessId, {
          supplier_name: supplier,
          purchase_date: new Date('2026-11-20T15:00:00.000Z'),
          purchase_price: 1,
          freight_cost: 0,
          notes: `media-${stamp}`
        });
        const item = await bindTenant(tx, businessId).then(() => tx.orm.public.Item.create({
          business_id: businessId,
          acquisition_id: acquisition.id,
          name: 'Photo',
          sku: `sku-media-${stamp}`,
          condition: 'used_good',
          allocated_cost: '1.00',
          status: 'ready_to_list'
        }));
        await bindTenant(tx, businessId);
        await tx.orm.public.ItemImage.create({
          business_id: businessId,
          item_id: item.id,
          url: `http://media.test/media/${stored.storageKey}`,
          storage_key: stored.storageKey,
          position: 0
        });

        const found = await fetch(`${baseUrl}${signedPath(stored.storageKey)}`);
        expect(found.status).toBe(200);
        expect(found.headers.get('content-type')).toBe('image/png');
        expect(found.headers.get('x-content-type-options')).toBe('nosniff');
        expect(found.headers.get('cache-control')).toBe('private, max-age=900');
        expect(Buffer.from(await found.arrayBuffer()).equals(PNG_1X1)).toBe(true);

        const cookie = getSuiteCookie() ?? '';
        const traversal = await fetch(`${baseUrl}/media/..%2Fsecret.png`, { headers: { cookie } });
        expect(traversal.status).toBe(400);

        const slashed = await fetch(`${baseUrl}/media/nested/file.png`, { headers: { cookie } });
        expect(slashed.status).toBe(404);
      });
    });
  });
});
