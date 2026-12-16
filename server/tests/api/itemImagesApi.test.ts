import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { hashPassword } from '@/auth/password.js';
import { SESSION_MAX_AGE_MS, createSessionToken, hashSessionToken } from '@/auth/session.js';
import { bindTenant } from '@/auth/tenant.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId, getSuiteCookie } from '../helpers/SuiteAuth.js';
import { apiRequest, createTestApp, suiteFetch, withTestServer } from '../helpers/http.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

type Gallery = {
  images: Array<{ id: number; url: string; position: number }>;
  urls: string[];
};

const uploadPhoto = async (baseUrl: string, itemId: number, bytes: Buffer, filename: string, type: string) => {
  const body = new FormData();
  body.set('file', new Blob([bytes], { type }), filename);
  const response = await suiteFetch(`${baseUrl}/items/${itemId}/images`, { method: 'POST', body });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) satisfies Gallery : null };
};

describe('item images API', () => {
  let imageDir = '';

  beforeEach(async () => {
    imageDir = await mkdtemp(join(tmpdir(), 'listing-item-images-'));
    process.env['IMAGE_DIR'] = imageDir;
    process.env['PUBLIC_API_URL'] = 'http://media.test';
  });

  afterEach(async () => {
    delete process.env['IMAGE_DIR'];
    delete process.env['PUBLIC_API_URL'];
    await rm(imageDir, { recursive: true, force: true });
  });

  it('uploads photos, lists them, and uses the first as thumbnail_url', async () => {
    const stamp = uniqueStamp();
    const supplier = `Probe Images ${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 8,
          freight_cost: 0,
          notes: `images-${stamp}`
        });
        expect(acquisitionRes.status).toBe(201);
        const acquisition = acquisitionRes.json satisfies { id: number };
        const item = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Camera',
          sku: `sku-img-${stamp}`,
          condition: 'used_good',
          allocated_cost: '8.00',
          status: 'ready_to_list'
        }));

        const first = await uploadPhoto(baseUrl, item.id, PNG_1X1, 'cover.png', 'image/png');
        expect(first.status).toBe(201);
        expect(first.json?.images).toHaveLength(1);
        expect(first.json?.images[0]?.position).toBe(0);
        expect(first.json?.images[0]?.url).toMatch(/^http:\/\/media\.test\/media\/[A-Za-z0-9_-]+\.png$/);
        expect(first.json?.urls).toEqual([first.json?.images[0]?.url]);

        const second = await uploadPhoto(baseUrl, item.id, PNG_1X1, 'side.png', 'image/png');
        expect(second.status).toBe(201);
        expect(second.json?.images.map((image) => image.position)).toEqual([0, 1]);

        const gallery = await apiRequest(baseUrl, 'GET', `/items/${item.id}/images`);
        expect(gallery.status).toBe(200);
        expect(gallery.json).toEqual(second.json);

        const page = await apiRequest(baseUrl, 'GET', `/items?sku=${encodeURIComponent(item.sku)}`);
        expect(page.status).toBe(200);
        const listed = (page.json satisfies { items: Array<{ id: number; thumbnail_url: string | null }> }).items.find(
          (row) => row.id === item.id
        );
        expect(listed?.thumbnail_url).toBe(first.json?.images[0]?.url);

        const stored = await tx.orm.public.ItemImage.where({ item_id: item.id }).orderBy((image) => image.position.asc()).all();
        expect(stored[0]?.storage_key).toMatch(/^[A-Za-z0-9_-]+\.png$/);
        expect(stored[1]?.position).toBe(1);

        await tx.execute(tx.raw.sql`SELECT app_insert_business(${`Other ${stamp}`})`.affectedCount().build());
        const otherBusiness = await tx.orm.public.Business.first();
        if (!otherBusiness) throw new Error('Failed to create business.');
        const otherUser = await tx.orm.public.User.create({
          business_id: otherBusiness.id,
          email: `other-${stamp}@example.invalid`,
          password_hash: await hashPassword('other-password')
        });
        const otherToken = createSessionToken();
        await tx.orm.public.Session.create({
          user_id: otherUser.id,
          token_hash: hashSessionToken(otherToken),
          expires_at: new Date(Date.now() + SESSION_MAX_AGE_MS)
        });

        const media = await fetch(`${baseUrl}/media/${stored[0]?.storage_key}`, {
          headers: { cookie: getSuiteCookie() ?? '' }
        });
        expect(media.status).toBe(200);

        const foreignMedia = await fetch(`${baseUrl}/media/${stored[0]?.storage_key}`, {
          headers: { cookie: `sid=${otherToken}` }
        });
        expect(foreignMedia.status).toBe(404);

        const badType = await uploadPhoto(baseUrl, item.id, Buffer.from('not-an-image'), 'notes.txt', 'text/plain');
        expect(badType.status).toBe(400);

        for (let index = stored.length; index < 8; index += 1) {
          const extra = await uploadPhoto(baseUrl, item.id, PNG_1X1, `extra-${index}.png`, 'image/png');
          expect(extra.status).toBe(201);
        }
        const ninth = await uploadPhoto(baseUrl, item.id, PNG_1X1, 'ninth.png', 'image/png');
        expect(ninth.status).toBe(400);

        const missing = await uploadPhoto(baseUrl, 9_999_999, PNG_1X1, 'missing.png', 'image/png');
        expect(missing.status).toBe(404);

        const replaced = await apiRequest(baseUrl, 'PUT', `/items/${item.id}/images`, {
          urls: ['https://images.example/legacy.jpg']
        });
        expect(replaced.status).toBe(200);
        expect(replaced.json).toEqual({
          images: [expect.objectContaining({ url: 'https://images.example/legacy.jpg', position: 0 })],
          urls: ['https://images.example/legacy.jpg']
        });
      });
    });
  });

  it('reorders and deletes photos, including the cover', async () => {
    const stamp = uniqueStamp();
    const supplier = `Probe Gallery ${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier })).status).toBe(201);
        const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: supplier,
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 8,
          freight_cost: 0,
          notes: `gallery-${stamp}`
        });
        const acquisition = acquisitionRes.json satisfies { id: number };
        const item = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Lens',
          sku: `sku-gal-${stamp}`,
          condition: 'used_good',
          allocated_cost: '8.00',
          status: 'ready_to_list'
        }));
        const other = await bindTenant(tx, getSuiteBusinessId()).then(() => tx.orm.public.Item.create({
          business_id: getSuiteBusinessId(),
          acquisition_id: acquisition.id,
          name: 'Body',
          sku: `sku-oth-${stamp}`,
          condition: 'used_good',
          allocated_cost: '8.00',
          status: 'ready_to_list'
        }));

        const first = await uploadPhoto(baseUrl, item.id, PNG_1X1, 'a.png', 'image/png');
        const second = await uploadPhoto(baseUrl, item.id, PNG_1X1, 'b.png', 'image/png');
        const third = await uploadPhoto(baseUrl, item.id, PNG_1X1, 'c.png', 'image/png');
        const otherPhoto = await uploadPhoto(baseUrl, other.id, PNG_1X1, 'other.png', 'image/png');
        const ids = third.json?.images.map((image) => image.id) ?? [];
        const coverId = first.json?.images[0]?.id;
        const middleId = second.json?.images[1]?.id;
        const lastId = third.json?.images[2]?.id;
        expect(ids).toHaveLength(3);

        const badOrder = await apiRequest(baseUrl, 'PUT', `/items/${item.id}/images/order`, {
          ids: [coverId, middleId]
        });
        expect(badOrder.status).toBe(400);

        const reordered = await apiRequest(baseUrl, 'PUT', `/items/${item.id}/images/order`, {
          ids: [lastId, coverId, middleId]
        });
        expect(reordered.status).toBe(200);
        expect((reordered.json satisfies Gallery).images.map((image) => image.id)).toEqual([lastId, coverId, middleId]);
        expect((reordered.json satisfies Gallery).images.map((image) => image.position)).toEqual([0, 1, 2]);

        const afterReorder = await apiRequest(baseUrl, 'GET', `/items?sku=${encodeURIComponent(item.sku)}`);
        const listed = (afterReorder.json satisfies { items: Array<{ id: number; thumbnail_url: string | null }> }).items.find(
          (row) => row.id === item.id
        );
        expect(listed?.thumbnail_url).toBe((reordered.json satisfies Gallery).images[0]?.url);

        const foreign = await apiRequest(
          baseUrl,
          'DELETE',
          `/items/${item.id}/images/${otherPhoto.json?.images[0]?.id}`
        );
        expect(foreign.status).toBe(404);

        const deletedCover = await apiRequest(baseUrl, 'DELETE', `/items/${item.id}/images/${lastId}`);
        expect(deletedCover.status).toBe(200);
        expect((deletedCover.json satisfies Gallery).images.map((image) => image.id)).toEqual([coverId, middleId]);

        const afterDelete = await apiRequest(baseUrl, 'GET', `/items?sku=${encodeURIComponent(item.sku)}`);
        const nextCover = (afterDelete.json satisfies { items: Array<{ id: number; thumbnail_url: string | null }> }).items.find(
          (row) => row.id === item.id
        );
        expect(nextCover?.thumbnail_url).toBe((deletedCover.json satisfies Gallery).images[0]?.url);

        expect((await apiRequest(baseUrl, 'DELETE', `/items/${item.id}/images/${coverId}`)).status).toBe(200);
        const lastDelete = await apiRequest(baseUrl, 'DELETE', `/items/${item.id}/images/${middleId}`);
        expect(lastDelete.status).toBe(200);
        expect(lastDelete.json).toEqual({ images: [], urls: [] });

        const empty = await apiRequest(baseUrl, 'GET', `/items?sku=${encodeURIComponent(item.sku)}`);
        const bare = (empty.json satisfies { items: Array<{ id: number; thumbnail_url: string | null }> }).items.find(
          (row) => row.id === item.id
        );
        expect(bare?.thumbnail_url).toBeNull();
      });
    });
  });
});
