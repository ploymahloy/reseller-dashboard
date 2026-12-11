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
