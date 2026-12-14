import { randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGES_PER_ITEM = 8;

const DEFAULT_IMAGE_DIR = fileURLToPath(new URL('../../data/images', import.meta.url));
const STORAGE_KEY = /^[A-Za-z0-9_-]+\.(jpg|png|webp)$/;

export type ImageKind = {
  ext: 'jpg' | 'png' | 'webp';
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
};

export type StoredImage = ImageKind & {
  storageKey: string;
};

export const imageDir = () => process.env['IMAGE_DIR'] ?? DEFAULT_IMAGE_DIR;

export const isSafeStorageKey = (value: string) => STORAGE_KEY.test(value);

const startsWith = (bytes: Buffer, signature: readonly number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

export const inspectImage = (bytes: Buffer): ImageKind => {
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error('Image must be 8 MB or smaller.');
  }

  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }

  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ext: 'png', contentType: 'image/png' };
  }

  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', contentType: 'image/webp' };
  }

  throw new Error('Image must be a JPEG, PNG, or WebP file.');
};

export const writeStoredImage = async (bytes: Buffer): Promise<StoredImage> => {
  const kind = inspectImage(bytes);
  const storageKey = `${randomBytes(16).toString('hex')}.${kind.ext}`;
  const dir = imageDir();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, storageKey), bytes);
  return { storageKey, ...kind };
};

export const readStoredImage = async (storageKey: string): Promise<{ bytes: Buffer; contentType: string } | null> => {
  if (!isSafeStorageKey(storageKey)) return null;
  try {
    const bytes = await readFile(join(imageDir(), storageKey));
    const kind = inspectImage(bytes);
    return { bytes, contentType: kind.contentType };
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
};

export const deleteStoredImage = async (storageKey: string): Promise<void> => {
  if (!isSafeStorageKey(storageKey)) return;
  try {
    await unlink(join(imageDir(), storageKey));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
};
