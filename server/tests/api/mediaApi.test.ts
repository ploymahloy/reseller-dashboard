import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { writeStoredImage } from '@/item/image.store.js';

import { createTestApp, withTestServer } from '../helpers/http.js';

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

    await withTestServer(app, async (baseUrl) => {
      const found = await fetch(`${baseUrl}/media/${stored.storageKey}`);
      expect(found.status).toBe(200);
      expect(found.headers.get('content-type')).toBe('image/png');
      expect(found.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await found.arrayBuffer()).equals(PNG_1X1)).toBe(true);

      const missing = await fetch(`${baseUrl}/media/missing-file.png`);
      expect(missing.status).toBe(404);

      const traversal = await fetch(`${baseUrl}/media/..%2Fsecret.png`);
      expect(traversal.status).toBe(400);

      const slashed = await fetch(`${baseUrl}/media/nested/file.png`);
      expect(slashed.status).toBe(404);
    });
  });
});
