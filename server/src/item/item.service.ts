import { type AllocatedLine } from '@/item/allocate.js';
import { db, Tx } from '@/prisma/db.js';

import {
  type Item,
  ItemQuantitySchema,
  type ItemQuantity,
  ItemSchema,
  type ItemListQuery,
  type ItemPage,
  type ItemQuantitySortField,
  type AcquisitionItemLine,
  CreateItemRequest
} from './item.schema.js';
import { type SortOrder } from '@/shared/schema.js';
import { asMoney, escapeLike } from '@/shared/utils.js';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

const asItems = (rows: ReadonlyArray<{ allocated_cost: string }>): Item[] =>
  rows.map((item) =>
    ItemSchema.parse({
      ...item,
      allocated_cost: asMoney(item.allocated_cost)
    })
  );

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
    default:
      return query
        .orderBy((item) => direction(item.id, order))
        .orderBy((item) => direction(item.created_at, order));
  }
};

export const getItems = async (filter: ItemListQuery = {}): Promise<ItemPage> => {
  let query = db.orm.public.Item;

  const id = filter.id;
  if (id !== undefined) query = query.where((item) => item.id.eq(id));

  const acquisitionId = filter.acquisition_id;
  if (acquisitionId !== undefined) query = query.where((item) => item.acquisition_id.eq(acquisitionId));

  const name = filter.name;
  if (name !== undefined) query = query.where((item) => item.name.ilike(`%${escapeLike(name)}%`));

  const sku = filter.sku;
  if (sku !== undefined) query = query.where((item) => item.sku.like(`%${sku}%`));

  const condition = filter.condition;
  if (condition !== undefined) query = query.where((item) => item.condition.eq(condition));

  const status = filter.status;
  if (status !== undefined) query = query.where((item) => item.status.eq(status));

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
    highest_allocated_cost: agg.max('allocated_cost')
  }));

  const highestAllocatedCost = highest.highest_allocated_cost === null ? 0 : asMoney(highest.highest_allocated_cost);

  const allocatedCost = filter.allocated_cost;
  if (allocatedCost !== undefined) query = query.where((item) => item.allocated_cost.gte(allocatedCost.toFixed(2)));

  const allocatedCostMax = filter.allocated_cost_max;
  if (allocatedCostMax !== undefined) query = query.where((item) => item.allocated_cost.lte(allocatedCostMax.toFixed(2)));

  const sorted = sortItems(query, filter.sort, filter.order ?? 'asc');

  const paginated = filter.page !== undefined || filter.page_size !== undefined;
  if (!paginated) {
    const items = asItems(await (sorted ?? query).all());
    return {
      items,
      page: 1,
      page_size: items.length,
      total_items: items.length,
      highest_allocated_cost: highestAllocatedCost,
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
    items: asItems(rows),
    page,
    page_size: pageSize,
    total_items: counted.total_items,
    highest_allocated_cost: highestAllocatedCost,
    available_statuses: availableStatuses,
    available_conditions: availableConditions,
  };
};

export const getItemQuantities = async (
  sortOnColumn: ItemQuantitySortField = 'sku',
  order: SortOrder = 'asc'
): Promise<ItemQuantity[]> => {
  const rows = await db.orm.public.Item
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
};

export const updateItem = async (id: Item['id'], data: Partial<Item>): Promise<Item> => {
  const { allocated_cost: allocatedCost, ...fields } = data;
  const changes = allocatedCost === undefined
    ? fields
    : { ...fields, allocated_cost: allocatedCost.toFixed(2) };

  const updatedItem = await db.orm.public.Item.where({ id }).update(changes);
  if (updatedItem === null) throw new Error('Item does not exist');

  return ItemSchema.parse({
    ...updatedItem,
    allocated_cost: asMoney(updatedItem.allocated_cost)
  });
};

export const createItem = async (data: CreateItemRequest): Promise<Item> => {
  const newitem = await db.orm.public.Item.create({
    ...data,
    allocated_cost: data.allocated_cost.toFixed(2)
  });

  if (newitem === null) throw new Error('Failed to create item');
  return ItemSchema.parse({
    ...newitem,
    allocated_cost: asMoney(newitem.allocated_cost)
  });
};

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

export const createItems = async (tx: Tx, items: CreateItemRequest[]): Promise<Item[]> => {
  const created: Item[] = [];
  for (const item of items) {
    const row = await tx.orm.public.Item.create({
      ...item,
      allocated_cost: item.allocated_cost.toFixed(2),
    });
    created.push(ItemSchema.parse({ ...row, allocated_cost: asMoney(row.allocated_cost) }));
  }
  return created;
};