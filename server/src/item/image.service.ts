import { withBusiness } from '@/auth/tenant.js';
import { db, type Tx } from '@/prisma/db.js';
import { HttpsUrl } from '@/shared/url.js';

import {
  MAX_IMAGES_PER_ITEM,
  deleteStoredImage,
  writeStoredImage
} from './image.store.js';
import { signMediaUrl } from './media-signature.js';

type ImageClient = typeof db | Tx;

export type ItemImageRecord = {
  id: number;
  url: string;
  position: number;
};

export type ItemImageGallery = {
  images: ItemImageRecord[];
  urls: string[];
};

export const publicApiUrl = () => (process.env['PUBLIC_API_URL'] ?? 'http://localhost:3000').replace(/\/$/, '');

export const mediaUrlFor = (storageKey: string) => `${publicApiUrl()}/media/${storageKey}`;

const toGallery = (rows: Array<{ id: number; url: string; position: number }>): ItemImageGallery => ({
  images: rows.map((row) => ({ id: row.id, url: row.url, position: row.position })),
  urls: rows.map((row) => row.url)
});

const requireItem = async (client: ImageClient, businessId: number, itemId: number) => {
  const item = await client.orm.public.Item.where({ id: itemId, business_id: businessId }).first();
  if (!item) throw new Error('Item does not exist');
  return item;
};

export const listItemImages = async (
  client: ImageClient,
  businessId: number,
  itemId: number
): Promise<ItemImageGallery> => withBusiness(businessId, async () => {
  await requireItem(client, businessId, itemId);
  const rows = await client.orm.public.ItemImage
    .where({ item_id: itemId, business_id: businessId })
    .orderBy((image) => image.position.asc())
    .all();
  return toGallery(rows);
});

export const listItemImageUrls = async (
  client: ImageClient,
  businessId: number,
  itemId: number
): Promise<string[]> => withBusiness(businessId, async () => {
  await requireItem(client, businessId, itemId);
  const rows = await client.orm.public.ItemImage
    .where({ item_id: itemId, business_id: businessId })
    .orderBy((image) => image.position.asc())
    .all();
  return rows.map((row) => (row.storage_key ? signMediaUrl(businessId, row.storage_key) : row.url));
});

/** First image URL per item (lowest position). Missing items are omitted from the map. */
export const thumbnailsForItems = async (
  client: ImageClient,
  itemIds: readonly number[]
): Promise<Map<number, string>> => {
  if (itemIds.length === 0) return new Map();
  const rows = await client.orm.public.ItemImage
    .where((image) => image.item_id.in(itemIds))
    .orderBy((image) => image.position.asc())
    .all();
  const thumbnails = new Map<number, string>();
  for (const row of rows) {
    if (!thumbnails.has(row.item_id)) thumbnails.set(row.item_id, row.url);
  }
  return thumbnails;
};

const storedKeysForItem = async (client: ImageClient, businessId: number, itemId: number) => {
  const rows = await client.orm.public.ItemImage.where({ item_id: itemId, business_id: businessId }).all();
  return rows.flatMap((row) => (row.storage_key ? [row.storage_key] : []));
};

const deleteStoredKeys = async (keys: readonly string[]) => {
  for (const key of keys) {
    try {
      await deleteStoredImage(key);
    } catch (error) {
      console.error(error);
    }
  }
};

export const replaceItemImages = async (
  businessId: number,
  itemId: number,
  urls: readonly string[]
): Promise<string[]> => withBusiness(businessId, async () => {
  for (const url of urls) {
    if (!HttpsUrl.safeParse(url).success) {
      throw new Error('Image URL must be an https URL.');
    }
  }

  const previousKeys = await storedKeysForItem(db, businessId, itemId);

  const gallery = await db.transaction(async (tx) => {
    await requireItem(tx, businessId, itemId);
    await tx.orm.public.ItemImage.where({ item_id: itemId, business_id: businessId }).deleteAll();
    for (const [position, url] of urls.entries()) {
      await tx.orm.public.ItemImage.create({
        business_id: businessId,
        item_id: itemId,
        url,
        position,
        storage_key: null
      });
    }
    return listItemImages(tx, businessId, itemId);
  });

  await deleteStoredKeys(previousKeys);
  return gallery.urls;
});

export class ItemImageLimitError extends Error {
  constructor() {
    super('An item can have at most 8 photos.');
    this.name = 'ItemImageLimitError';
  }
}

export class ItemImageOrderError extends Error {
  constructor() {
    super('Image order must include each photo once.');
    this.name = 'ItemImageOrderError';
  }
}

export class ItemImageNotFoundError extends Error {
  constructor() {
    super('Image does not exist');
    this.name = 'ItemImageNotFoundError';
  }
}

export const reorderItemImages = async (
  businessId: number,
  itemId: number,
  ids: readonly number[]
): Promise<ItemImageGallery> => withBusiness(businessId, async () => db.transaction(async (tx) => {
    await requireItem(tx, businessId, itemId);

    const rows = await tx.orm.public.ItemImage.where({ item_id: itemId, business_id: businessId }).all();
    const currentIds = new Set(rows.map((row) => row.id));
    const uniqueIds = new Set(ids);
    if (ids.length !== rows.length || uniqueIds.size !== ids.length || ids.some((id) => !currentIds.has(id))) {
      throw new ItemImageOrderError();
    }

    for (const [position, id] of ids.entries()) {
      await tx.orm.public.ItemImage.where({ id, business_id: businessId }).update({ position });
    }
    return listItemImages(tx, businessId, itemId);
  }));

export const deleteItemImage = async (
  businessId: number,
  itemId: number,
  imageId: number
): Promise<ItemImageGallery> => withBusiness(businessId, async () => {
  let storageKey: string | null = null;

  const gallery = await db.transaction(async (tx) => {
    await requireItem(tx, businessId, itemId);

    const image = await tx.orm.public.ItemImage.where({ id: imageId, item_id: itemId, business_id: businessId }).first();
    if (!image) throw new ItemImageNotFoundError();
    storageKey = image.storage_key;

    await tx.orm.public.ItemImage.where({ id: imageId, business_id: businessId }).delete();
    const remaining = await tx.orm.public.ItemImage
      .where({ item_id: itemId, business_id: businessId })
      .orderBy((row) => row.position.asc())
      .all();
    for (const [position, row] of remaining.entries()) {
      if (row.position !== position) {
        await tx.orm.public.ItemImage.where({ id: row.id, business_id: businessId }).update({ position });
      }
    }
    return listItemImages(tx, businessId, itemId);
  });

  if (storageKey) await deleteStoredKeys([storageKey]);
  return gallery;
});

export const appendUploadedImage = async (
  businessId: number,
  itemId: number,
  bytes: Buffer
): Promise<ItemImageGallery> => withBusiness(businessId, async () => {
  const stored = await writeStoredImage(bytes);

  try {
    return await db.transaction(async (tx) => {
      await requireItem(tx, businessId, itemId);

      const existing = await tx.orm.public.ItemImage.where({ item_id: itemId, business_id: businessId }).all();
      if (existing.length >= MAX_IMAGES_PER_ITEM) throw new ItemImageLimitError();

      const position = existing.reduce((max, row) => Math.max(max, row.position), -1) + 1;
      await tx.orm.public.ItemImage.create({
        business_id: businessId,
        item_id: itemId,
        url: mediaUrlFor(stored.storageKey),
        storage_key: stored.storageKey,
        position
      });
      return listItemImages(tx, businessId, itemId);
    });
  } catch (error) {
    await deleteStoredImage(stored.storageKey);
    throw error;
  }
});
