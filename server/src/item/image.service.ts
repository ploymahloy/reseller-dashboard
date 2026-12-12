import { db, type Tx } from '@/prisma/db.js';
import { HttpsUrl } from '@/shared/url.js';

type ImageClient = typeof db | Tx;

export const listItemImageUrls = async (client: ImageClient, itemId: number): Promise<string[]> => {
  const rows = await client.orm.public.ItemImage
    .where({ item_id: itemId })
    .orderBy((image) => image.position.asc())
    .all();
  return rows.map((row) => row.url);
};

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

export const replaceItemImages = async (itemId: number, urls: readonly string[]): Promise<string[]> => {
  for (const url of urls) {
    if (!HttpsUrl.safeParse(url).success) {
      throw new Error('Image URL must be an https URL.');
    }
  }

  return db.transaction(async (tx) => {
    const item = await tx.orm.public.Item.where({ id: itemId }).first();
    if (!item) throw new Error('Item does not exist');
    await tx.orm.public.ItemImage.where({ item_id: itemId }).deleteAll();
    for (const [position, url] of urls.entries()) {
      await tx.orm.public.ItemImage.create({ item_id: itemId, url, position });
    }
    return listItemImageUrls(tx, itemId);
  });
};
