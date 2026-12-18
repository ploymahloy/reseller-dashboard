import { withBusiness } from '@/auth/tenant.js';
import { db, type Tx } from '@/prisma/db.js';
import {
  type CreateListingRequest,
  type Listing,
  ListingDetailsSchema,
  ListingSchema,
  type ListingStatus,
  type UpdateListingRequest,
  mirroredListingUrl,
  platformFromUrl
} from 'shared/listing.schema';
import { listingKind } from 'shared/listing.lifecycle';
import { isListingUrl } from 'shared/url';
import { asMoney } from 'shared/utils';

type ListingClient = typeof db | Tx;

type ListingRow = {
  id: number;
  item_id: number;
  platform: Listing['platform'];
  status: ListingStatus;
  price: string;
  url: string;
  external_id: string | null;
  category_id: string | null;
  details: string;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
};

export class DuplicateListingPlatformError extends Error {
  constructor() {
    super('This item already has a listing on that platform.');
    this.name = 'DuplicateListingPlatformError';
  }
}

export class ListingNotFoundError extends Error {
  constructor() {
    super('Listing does not exist');
    this.name = 'ListingNotFoundError';
  }
}

export class ActiveListingRequiresUrlError extends Error {
  constructor() {
    super('An active listing requires an http or https URL.');
    this.name = 'ActiveListingRequiresUrlError';
  }
}

const parseDetails = (value: string) => {
  try {
    const parsed = ListingDetailsSchema.safeParse(JSON.parse(value));
    if (parsed.success) return parsed.data;
  } catch {
    // Stored details that are not JSON fall back to an empty aspect list.
  }
  return { aspects: [] };
};

export const toListing = (row: ListingRow): Listing =>
  ListingSchema.parse({
    ...row,
    price: asMoney(row.price),
    details: parseDetails(row.details)
  });

const detailsText = (details: Listing['details'] | undefined, current = '{"aspects":[]}') =>
  details === undefined ? current : JSON.stringify(details);

export const listingsForItems = async (
  client: ListingClient,
  itemIds: readonly number[]
): Promise<ListingRow[]> => {
  if (itemIds.length === 0) return [];
  return client.orm.public.Listing.where((listing) => listing.item_id.in(itemIds)).all();
};

export const refreshListingMirror = async (
  client: ListingClient,
  businessId: number,
  itemId: number
): Promise<void> => withBusiness(businessId, async () => {
  const listings = await client.orm.public.Listing.where({ item_id: itemId, business_id: businessId }).all();
  await client.orm.public.Item.where({ id: itemId, business_id: businessId }).update({
    listing_url: mirroredListingUrl(listings)
  });
});

export const backfillListingFromItem = async (
  client: ListingClient,
  businessId: number,
  itemId: number
): Promise<Listing | null> => withBusiness(businessId, async () => {
  const item = await client.orm.public.Item.where({ id: itemId, business_id: businessId }).first();
  if (!item || item.listing_url === '') return null;
  const existing = await client.orm.public.Listing.where({ item_id: itemId, business_id: businessId }).all();
  if (existing.length > 0) return null;

  const row = await client.orm.public.Listing.create({
    business_id: businessId,
    item_id: itemId,
    platform: platformFromUrl(item.listing_url),
    status: item.status === 'listed' ? 'active' : 'draft',
    price: item.list_price ?? '0.00',
    url: item.listing_url
  });
  await refreshListingMirror(client, businessId, itemId);
  return toListing(row);
});

export const syncListingFromUrl = async (
  client: ListingClient,
  businessId: number,
  itemId: number,
  url: string,
  price: number | null
): Promise<void> => withBusiness(businessId, async () => {
  const trimmed = url.trim();
  const existing = await client.orm.public.Listing.where({ item_id: itemId, business_id: businessId }).all();
  if (existing.length > 1) {
    await refreshListingMirror(client, businessId, itemId);
    return;
  }

  if (trimmed === '') {
    const only = existing[0];
    if (only) {
      await client.orm.public.Listing.where({ id: only.id, business_id: businessId }).update({ url: '', status: 'draft' });
    }
    await refreshListingMirror(client, businessId, itemId);
    return;
  }

  const platform = platformFromUrl(trimmed);
  const priceText = (price ?? 0).toFixed(2);
  const only = existing[0];
  if (!only) {
    await client.orm.public.Listing.create({
      business_id: businessId,
      item_id: itemId,
      platform,
      status: 'active',
      price: priceText,
      url: trimmed
    });
  } else {
    await client.orm.public.Listing.where({ id: only.id, business_id: businessId }).update({
      platform,
      status: 'active',
      price: priceText,
      url: trimmed
    });
  }
  await refreshListingMirror(client, businessId, itemId);
});

const assertActiveUrl = (status: ListingStatus, url: string) => {
  if (status === 'active' && !isListingUrl(url)) throw new ActiveListingRequiresUrlError();
};

export const getListing = async (businessId: number, id: Listing['id']): Promise<Listing> =>
  withBusiness(businessId, async () => {
    const row = await db.orm.public.Listing.where({ id, business_id: businessId }).first();
    if (!row) throw new ListingNotFoundError();
    return toListing(row);
  });

export const createListing = async (businessId: number, input: CreateListingRequest): Promise<Listing> =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const item = await tx.orm.public.Item.where({ id: input.item_id, business_id: businessId }).first();
    if (!item) throw new Error('Item does not exist');

    const duplicate = await tx.orm.public.Listing
      .where({ item_id: input.item_id, platform: input.platform, business_id: businessId })
      .first();
    if (duplicate) throw new DuplicateListingPlatformError();

    const url = input.url.trim();
    const status = input.status ?? (isListingUrl(url) ? 'active' : 'draft');
    assertActiveUrl(status, url);

    const row = await tx.orm.public.Listing.create({
      business_id: businessId,
      item_id: input.item_id,
      platform: input.platform,
      status,
      price: input.price.toFixed(2),
      url,
      category_id: input.category_id ?? null,
      details: detailsText(input.details)
    });
    await reconcileItemListingStatus(tx, businessId, input.item_id);
    return toListing(row);
  }));

export const updateListing = async (
  businessId: number,
  id: Listing['id'],
  patch: UpdateListingRequest
): Promise<Listing> =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const current = await tx.orm.public.Listing.where({ id, business_id: businessId }).first();
    if (!current) throw new ListingNotFoundError();

    const platform = patch.platform ?? current.platform;
    if (platform !== current.platform) {
      const duplicate = await tx.orm.public.Listing
        .where({ item_id: current.item_id, platform, business_id: businessId })
        .first();
      if (duplicate && duplicate.id !== current.id) throw new DuplicateListingPlatformError();
    }

    const url = patch.url !== undefined ? patch.url.trim() : current.url;
    const status = patch.status ?? current.status;
    assertActiveUrl(status, url);

    const updated = await tx.orm.public.Listing.where({ id, business_id: businessId }).update({
      platform,
      status,
      url,
      ...(patch.price === undefined ? {} : { price: patch.price.toFixed(2) }),
      ...(patch.category_id === undefined ? {} : { category_id: patch.category_id }),
      ...(patch.external_id === undefined ? {} : { external_id: patch.external_id }),
      ...(patch.last_error === undefined ? {} : { last_error: patch.last_error }),
      details: detailsText(patch.details, current.details)
    });
    if (!updated) throw new ListingNotFoundError();
    await reconcileItemListingStatus(tx, businessId, current.item_id);
    return toListing(updated);
  }));

const listingStatusForItem = (
  itemStatus: string,
  listings: ReadonlyArray<{ status: ListingStatus }>
): 'listed' | 'ready_to_list' | 'sold' | null => {
  if (listings.some((listing) => listing.status === 'sold')) return 'sold';
  const active = listings.some((listing) => listingKind(listing.status) === 'active');
  if (active) return 'listed';
  if (itemStatus === 'listed' || itemStatus === 'sold') return 'ready_to_list';
  return null;
};

export const reconcileItemListingStatus = async (
  client: ListingClient,
  businessId: number,
  itemId: number
): Promise<void> => withBusiness(businessId, async () => {
  const item = await client.orm.public.Item.where({ id: itemId, business_id: businessId }).first();
  if (!item) throw new Error('Item does not exist');
  const listings = await client.orm.public.Listing.where({ item_id: itemId, business_id: businessId }).all();
  const next = listingStatusForItem(item.status, listings);
  if (next === 'listed' && item.list_price === null) return;
  if (next !== null && next !== item.status) {
    await client.orm.public.Item.where({ id: itemId, business_id: businessId }).update({ status: next });
  }
  await refreshListingMirror(client, businessId, itemId);
});

export const endListing = async (businessId: number, id: Listing['id']): Promise<Listing> =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const current = await tx.orm.public.Listing.where({ id, business_id: businessId }).first();
    if (!current) throw new ListingNotFoundError();
    const updated = await tx.orm.public.Listing.where({ id, business_id: businessId }).update({
      status: 'ended',
      last_error: null
    });
    if (!updated) throw new ListingNotFoundError();
    await reconcileItemListingStatus(tx, businessId, current.item_id);
    return toListing(updated);
  }));

export const confirmListingEnded = async (businessId: number, id: Listing['id']): Promise<Listing> =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const current = await tx.orm.public.Listing.where({ id, business_id: businessId }).first();
    if (!current) throw new ListingNotFoundError();
    if (current.status !== 'end_pending' && current.status !== 'active') {
      return toListing(current);
    }
    const updated = await tx.orm.public.Listing.where({ id, business_id: businessId }).update({
      status: 'ended',
      last_error: null
    });
    if (!updated) throw new ListingNotFoundError();
    await reconcileItemListingStatus(tx, businessId, current.item_id);
    return toListing(updated);
  }));

export const markListingSold = async (
  businessId: number,
  id: Listing['id'],
  soldPrice?: number
): Promise<Listing> =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const current = await tx.orm.public.Listing.where({ id, business_id: businessId }).first();
    if (!current) throw new ListingNotFoundError();

    const recordedPrice = soldPrice ?? asMoney(current.price);
    if (recordedPrice < 0) throw new Error('A sold item requires a sold price.');

    const updated = await tx.orm.public.Listing.where({ id, business_id: businessId }).update({
      status: 'sold',
      last_error: null
    });
    if (!updated) throw new ListingNotFoundError();

    const siblings = await tx.orm.public.Listing
      .where({ item_id: current.item_id, business_id: businessId })
      .all();
    for (const sibling of siblings) {
      if (sibling.id === current.id || sibling.status !== 'active') continue;
      await tx.orm.public.Listing.where({ id: sibling.id, business_id: businessId }).update({ status: 'end_pending' });
    }

    await tx.orm.public.Item.where({ id: current.item_id, business_id: businessId }).update({
      sold_price: recordedPrice.toFixed(2),
      sold_at: new Date()
    });
    await reconcileItemListingStatus(tx, businessId, current.item_id);
    return toListing(updated);
  }));
