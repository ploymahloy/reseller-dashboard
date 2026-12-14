import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  MAX_IMAGE_BYTES,
  inspectImage,
  writeStoredImage
} from '@/item/image.store.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const JPEG_1X1 = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64'
);

const WEBP_1X1 = Buffer.from(
  'UklGRhYAAABXRUJQVlA4TAoAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
  'base64'
);

describe('image store', () => {
  let imageDir = '';

  beforeEach(async () => {
    imageDir = await mkdtemp(join(tmpdir(), 'listing-images-'));
    process.env['IMAGE_DIR'] = imageDir;
  });

  afterEach(async () => {
    delete process.env['IMAGE_DIR'];
    await rm(imageDir, { recursive: true, force: true });
  });

  it('detects jpeg, png, and webp bytes', () => {
    expect(inspectImage(JPEG_1X1)).toEqual({ ext: 'jpg', contentType: 'image/jpeg' });
    expect(inspectImage(PNG_1X1)).toEqual({ ext: 'png', contentType: 'image/png' });
    expect(inspectImage(WEBP_1X1)).toEqual({ ext: 'webp', contentType: 'image/webp' });
  });

  it('rejects svg, non-image bytes, and files over 8 MB', () => {
    expect(() => inspectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toThrow(/image/i);
    expect(() => inspectImage(Buffer.from('not-an-image'))).toThrow(/image/i);
    const oversized = Buffer.concat([JPEG_1X1, Buffer.alloc(MAX_IMAGE_BYTES)]);
    expect(() => inspectImage(oversized)).toThrow(/8 MB/i);
  });

  it('writes a random storage key under IMAGE_DIR', async () => {
    const stored = await writeStoredImage(PNG_1X1);
    expect(stored.storageKey).toMatch(/^[A-Za-z0-9_-]+\.png$/);
    expect(stored.contentType).toBe('image/png');
    const onDisk = await readFile(join(imageDir, stored.storageKey));
    expect(onDisk.equals(PNG_1X1)).toBe(true);
  });
});
