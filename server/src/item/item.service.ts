import { or } from '@prisma/orm-postgres/orm-client';

import { withBusiness } from '@/auth/tenant.js';

import { type AllocatedLine } from '@/item/allocate.js';
import { thumbnailsForItems } from '@/item/image.service.js';
import { mirroredListingUrl } from '@/listing/listing.schema.js';
import {
  listingsForItems,
  syncListingFromUrl,
  toListing
} from '@/listing/listing.service.js';
import { db, Tx } from '@/prisma/db.js';
import { isListingUrl } from '@/shared/url.js';

import {
  type Item,
  ItemQuantitySchema,
  type ItemQuantity,
  ItemSchema,
  type ItemListQuery,
  type ItemPage,
  type ItemQuantitySortField,
  type AcquisitionItemLine,
  type BatchUpdateItemEntry,
  CreateItemRequest
} from './item.schema.js';
import { type SortOrder } from '@/shared/schema.js';
import { asMoney, escapeLike } from '@/shared/utils.js';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

type ItemClient = typeof db | Tx;

const REALIZED_STATUSES = new Set(['sold', 'shipped', 'completed']);

export class BatchItemUpdateError extends Error {
  readonly id: number;
  override readonly cause: unknown;

  constructor(id: number, cause: unknown) {
    const message = cause instanceof Error ? cause.message : 'Failed to update item.';
    super(message);
    this.name = 'BatchItemUpdateError';
    this.id = id;
    this.cause = cause;
  }
}

const asListPrice = (value: string | null): number | null => (value === null ? null : asMoney(value));
const asSoldPrice = (value: string | null | undefined): number | null =>
  value === null || value === undefined ? null : asMoney(value);

const toItem = (
  row: { id: number; allocated_cost: string; list_price: string | null; sold_price?: string | null; sold_at?: Date | null },
  listings: Parameters<typeof toListing>[0][] = [],
  thumbnailUrl: string | null = null
): Item => {
  const parsedListings = listings.map((listing) => toListing(listing));
  return ItemSchema.parse({
    ...row,
    allocated_cost: asMoney(row.allocated_cost),
    list_price: asListPrice(row.list_price),
    sold_price: asSoldPrice(row.sold_price ?? null),
    sold_at: row.sold_at ?? null,
    listing_url: mirroredListingUrl(parsedListings),
    listings: parsedListings,
    thumbnail_url: thumbnailUrl
  });
};

const asItems = async (
  client: ItemClient,
  rows: ReadonlyArray<{ id: number; allocated_cost: string; list_price: string | null; sold_price?: string | null; sold_at?: Date | null }>
): Promise<Item[]> => {
  const itemIds = rows.map((row) => row.id);
  const [listings, thumbnails] = await Promise.all([
    listingsForItems(client, itemIds),
    thumbnailsForItems(client, itemIds)
  ]);
  return rows.map((row) => toItem(
    row,
    listings.filter((listing) => listing.item_id === row.id),
    thumbnails.get(row.id) ?? null
  ));
};

const compareInOrder = <Value>(
  left: Value,
  right: Value,
  order: SortOrder,
  by: (left: Value, right: Value) => number
) => (order === 'desc' ? by(right, left) : by(left, right));

const direction = <Result>(column: { asc(): Result; desc(): Result }, order: SortOrder): Result =>
  order === 'desc' ? column.desc() : column.asc();

const sortItems = (query: typeof db.orm.public.Item, sort: ItemListQuery['sort'], order: SortOrder): typeof db.orm.public.Item | null => {
  switch (sort) {
    case 'allocated_cost':
      return query
        .orderBy((item) => direction(item.allocated_cost, order))
        .orderBy((item) => direction(item.id, order));
    case 'list_price':
      return query
        .orderBy((item) => direction(item.list_price, order))
        .orderBy((item) => direction(item.id, order));
    case 'listing_url':
      return query
        .orderBy((item) => direction(item.listing_url, order))
        .orderBy((item) => direction(item.id, order));
    case 'created_at':
      return query
        .orderBy((item) => direction(item.created_at, order))
        .orderBy((item) => direction(item.id, order));
    case 'condition':
      return query
        .orderBy((item) => direction(item.condition, order))
        .orderBy((item) => direction(item.id, order));
    case 'name':
      return query
        .orderBy((item) => direction(item.name, order))
        .orderBy((item) => direction(item.id, order));
    case 'sku':
      return query
        .orderBy((item) => direction(item.sku, order))
        .orderBy((item) => direction(item.id, order));
    case 'status':
      return query
        .orderBy((item) => direction(item.status, order))
        .orderBy((item) => direction(item.id, order));
    case 'acquisition_id':
      return query
        .orderBy((item) => direction(item.acquisition_id, order))
        .orderBy((item) => direction(item.id, order));
    case 'date_listed':
      return query
        .orderBy((item, { fns }) => {
          const listedAt = fns.raw`(SELECT MIN(listing.created_at) FROM listing WHERE listing.item_id = ${item.id})`
            .returns({ codecId: 'pg/timestamptz-date@1', nullable: true });
          return order === 'desc'
            ? listedAt.desc({ nulls: 'last' })
            : listedAt.asc({ nulls: 'last' });
        })
        .orderBy((item) => direction(item.id, order));
    default:
      return query
        .orderBy((item) => direction(item.id, order))
        .orderBy((item) => direction(item.created_at, order));
  }
};

export const getItems = async (businessId: number, filter: ItemListQuery = {}): Promise<ItemPage> =>
  withBusiness(businessId, async () => {
  let query = db.orm.public.Item.where({ business_id: businessId });

  const id = filter.id;
  if (id !== undefined) query = query.where((item) => item.id.eq(id));

  const acquisitionId = filter.acquisition_id;
  if (acquisitionId !== undefined) query = query.where((item) => item.acquisition_id.eq(acquisitionId));

  const name = filter.name;
  if (name !== undefined) query = query.where((item) => item.name.ilike(`%${escapeLike(name)}%`));

  const sku = filter.sku;
  if (sku !== undefined) query = query.where((item) => item.sku.like(`%${sku}%`));

  const listingUrl = filter.listing_url;
  if (listingUrl !== undefined) {
    const matched = await db.orm.public.Listing
      .where({ business_id: businessId })
      .where((listing) => listing.url.ilike(`%${escapeLike(listingUrl)}%`))
      .all();
    const ids = [...new Set(matched.map((listing) => listing.item_id))];
    query = ids.length === 0
      ? query.where((item) => item.id.eq(-1))
      : query.where((item) => item.id.in(ids));
  }

  const condition = filter.condition;
  if (condition !== undefined) query = query.where((item) => item.condition.eq(condition));

  const status = filter.status;
  if (status !== undefined && filter.pending_takedown === 'true') {
    query = query.where((item) => or(
      item.status.eq(status),
      item.listings.some((listing) => listing.status.eq('end_pending'))
    ));
  } else if (status !== undefined) {
    query = query.where((item) => item.status.eq(status));
  }

  const createdAt = filter.created_at;
  if (createdAt !== undefined) {
    const start = new Date(createdAt);
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    query = query
      .where((item) => item.created_at.gte(start))
      .where((item) => item.created_at.lt(end));
  };

  const updatedAt = filter.updated_at;
  if (updatedAt !== undefined) {
    const start = new Date(updatedAt);
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    query = query
      .where((item) => item.updated_at.gte(start))
      .where((item) => item.updated_at.lt(end));
  };

  const availableStatuses = await query.distinct('status').all().then((rows) => rows.map((row) => row.status));
  const availableConditions = await query.distinct('condition').all().then((rows) => rows.map((row) => row.condition));

  const highest = await query.aggregate((agg) => ({
    highest_allocated_cost: agg.max('allocated_cost'),
    highest_list_price: agg.max('list_price')
  }));

  const highestAllocatedCost = highest.highest_allocated_cost === null ? 0 : asMoney(highest.highest_allocated_cost);
  const highestListPrice = highest.highest_list_price === null ? 0 : asMoney(highest.highest_list_price);

  const allocatedCost = filter.allocated_cost;
  if (allocatedCost !== undefined) query = query.where((item) => item.allocated_cost.gte(allocatedCost.toFixed(2)));

  const allocatedCostMax = filter.allocated_cost_max;
  if (allocatedCostMax !== undefined) query = query.where((item) => item.allocated_cost.lte(allocatedCostMax.toFixed(2)));

  const listPrice = filter.list_price;
  if (listPrice !== undefined) query = query.where((item) => item.list_price.gte(listPrice.toFixed(2)));

  const listPriceMax = filter.list_price_max;
  if (listPriceMax !== undefined) query = query.where((item) => item.list_price.lte(listPriceMax.toFixed(2)));

  const sorted = sortItems(query, filter.sort, filter.order ?? 'asc');

  const paginated = filter.page !== undefined || filter.page_size !== undefined;
  if (!paginated) {
    const items = await asItems(db, await (sorted ?? query).all());
    return {
      items,
      page: 1,
      page_size: items.length,
      total_items: items.length,
      highest_allocated_cost: highestAllocatedCost,
      highest_list_price: highestListPrice,
      available_statuses: availableStatuses,
      available_conditions: availableConditions,
    };
  }

  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(Math.max(1, filter.page_size ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const counted = await query.aggregate((agg) => ({ total_items: agg.count() }));
  const pageQuery = sorted ?? query.orderBy((item) => item.id.asc());
  const rows = await pageQuery.offset((page - 1) * pageSize).limit(pageSize).all();

  return {
    items: await asItems(db, rows),
    page,
    page_size: pageSize,
    total_items: counted.total_items,
    highest_allocated_cost: highestAllocatedCost,
    highest_list_price: highestListPrice,
    available_statuses: availableStatuses,
    available_conditions: availableConditions,
  };
});

export const getItemQuantities = async (
  businessId: number,
  sortOnColumn: ItemQuantitySortField = 'sku',
  order: SortOrder = 'asc'
): Promise<ItemQuantity[]> => withBusiness(businessId, async () => {
  const rows = await db.orm.public.Item
    .where({ business_id: businessId })
    .groupBy('sku')
    .aggregate((agg) => ({
      name: agg.min('name'), // Return the first name found for each sku
      quantity: agg.count()
    }));

  const quantities = rows.map((row) =>
    ItemQuantitySchema.parse({
      name: row.name,
      sku: row.sku,
      quantity: row.quantity
    })
  );

  return quantities.sort((left, right) => {
    switch (sortOnColumn) {
      case 'quantity':
        return compareInOrder(left.quantity, right.quantity, order, (a, b) => a - b);
      case 'name':
        return compareInOrder(left.name, right.name, order, (a, b) => a.localeCompare(b));
      case 'sku':
        return compareInOrder(left.sku, right.sku, order, (a, b) => a.localeCompare(b));
    }
  });
});

const updateItemWith = async (
  client: ItemClient,
  businessId: number,
  id: Item['id'],
  data: Partial<Item>
): Promise<Item> => {
  const current = await client.orm.public.Item.where({ id, business_id: businessId }).first();
  if (!current) throw new Error('Item does not exist');

  const nextStatus = data.status ?? current.status;
  const nextPrice = data.list_price !== undefined ? data.list_price : asListPrice(current.list_price);
  const existingListings = await listingsForItems(client, [id]);
  const providedUrl = data.listing_url;
  const urlProvided = providedUrl !== undefined;
  const trimmedUrl = providedUrl === undefined ? '' : providedUrl.trim();
  const willHaveActiveListing = urlProvided && existingListings.length <= 1
    ? isListingUrl(trimmedUrl)
    : existingListings.some((listing) => listing.status === 'active');
  if (nextStatus === 'listed' && nextPrice === null) throw new Error('A listed item requires a list price.');
  if (nextStatus === 'listed' && !willHaveActiveListing) throw new Error('A listed item requires a listing URL.');

  const nextSoldPrice = data.sold_price !== undefined ? data.sold_price : asSoldPrice(current.sold_price);
  if (REALIZED_STATUSES.has(nextStatus) && nextSoldPrice === null) throw new Error('A sold item requires a sold price.');

  const {
    allocated_cost: allocatedCost,
    list_price: listPrice,
    sold_price: soldPrice,
    listing_url: listingUrl,
    listings: _listings,
    sold_at: _soldAt,
    ...fields
  } = data;
  void _listings;
  void _soldAt;
  const becomingSold = REALIZED_STATUSES.has(nextStatus) && !REALIZED_STATUSES.has(current.status);
  const changes = {
    ...fields,
    ...(allocatedCost === undefined ? {} : { allocated_cost: allocatedCost.toFixed(2) }),
    ...(listPrice === undefined ? {} : { list_price: listPrice === null ? null : listPrice.toFixed(2) }),
    ...(soldPrice === undefined ? {} : { sold_price: soldPrice === null ? null : soldPrice.toFixed(2) }),
    ...(becomingSold || (soldPrice !== undefined && soldPrice !== null && current.sold_at === null)
      ? { sold_at: current.sold_at ?? new Date() }
      : {})
  };

  const updatedItem = await client.orm.public.Item.where({ id, business_id: businessId }).update(changes);
  if (updatedItem === null) throw new Error('Item does not exist');

  if (listingUrl !== undefined && existingListings.length <= 1) {
    await syncListingFromUrl(client, businessId, id, listingUrl, nextPrice);
  } else if (listingUrl !== undefined) {
    await client.orm.public.Item.where({ id, business_id: businessId }).update({
      listing_url: mirroredListingUrl(existingListings.map((listing) => toListing(listing)))
    });
  }

  const listings = await listingsForItems(client, [id]);
  return toItem(updatedItem, listings);
};

export const updateItem = async (businessId: number, id: Item['id'], data: Partial<Item>): Promise<Item> =>
  withBusiness(businessId, () => updateItemWith(db, businessId, id, data));

export const updateItems = async (
  businessId: number,
  entries: ReadonlyArray<BatchUpdateItemEntry>
): Promise<Item[]> =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const results: Item[] = [];
    for (const entry of entries) {
      const { id, ...data } = entry;
      try {
        results.push(await updateItemWith(tx, businessId, id, data));
      } catch (error) {
        throw new BatchItemUpdateError(id, error);
      }
    }
    return results;
  }));

export const createItem = async (businessId: number, data: CreateItemRequest): Promise<Item> =>
  withBusiness(businessId, async () => {
  const acquisition = await db.orm.public.Acquisition.where({ id: data.acquisition_id, business_id: businessId }).first();
  if (!acquisition) throw new Error('Item does not exist');
  const newitem = await db.orm.public.Item.create({
    ...data,
    business_id: businessId,
    allocated_cost: data.allocated_cost.toFixed(2)
  });

  if (newitem === null) throw new Error('Failed to create item');
  return toItem(newitem);
});

export const expandItemLines = (
  lines: ReadonlyArray<AllocatedLine<AcquisitionItemLine>>,
  acquisitionId: number
): CreateItemRequest[] =>
  lines.flatMap(({ quantity, allocated_cost: lineTotal, ...fields }) => {
    const totalCents = Math.round(lineTotal * 100);
    const baseCents = Math.floor(totalCents / quantity);
    const remainder = totalCents - baseCents * quantity;

    return Array.from({ length: quantity }, (_, index) => ({
      ...fields,
      acquisition_id: acquisitionId,
      allocated_cost: (baseCents + (index < remainder ? 1 : 0)) / 100
    }));
  });

export const createItems = async (tx: Tx, businessId: number, items: CreateItemRequest[]): Promise<Item[]> => {
  const created: Item[] = [];
  for (const item of items) {
    const row = await tx.orm.public.Item.create({
      ...item,
      business_id: businessId,
      allocated_cost: item.allocated_cost.toFixed(2),
    });
    created.push(toItem(row));
  }
  return created;
};