import { withBusiness } from '@/auth/tenant.js';
import { allocateAcquisitionCosts } from '@/item/allocate.js';
import { createItems, expandItemLines } from '@/item/item.service.js';
import { db, type Tx } from '@/prisma/db.js';

import { getSupplierName } from '@/supplier/supplier.service.js';
import type { SortOrder } from '@/shared/schema.js';
import {
  Acquisition,
  type AcquisitionListQuery,
  type AcquisitionPage,
  type CreateAcquisitionRequest
} from './acquisition.schema.js';
import { asMoney, escapeLike } from '@/shared/utils.js';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

const money = (value: number) => value.toFixed(2);
const purchaseDate = (value: Date) => value.toISOString().slice(0, 10);

const asAcquisitions = (rows: ReadonlyArray<{ purchase_price: string; freight_cost: string }>): Acquisition[] =>
  rows.map((row) =>
    Acquisition.parse({
      ...row,
      purchase_price: asMoney(row.purchase_price),
      freight_cost: asMoney(row.freight_cost)
    })
  );

const acquisitionNotFoundMessage = 'Acquisition does not exist.';

export const isAcquisitionNotFoundError = (error: unknown): error is Error =>
  error instanceof Error && error.message === acquisitionNotFoundMessage;

const insertAcquisition = async (
  tx: Tx,
  businessId: number,
  body: CreateAcquisitionRequest,
  supplierName: string
) => {
  const row = await tx.orm.public.Acquisition.create({
    business_id: businessId,
    supplier_name: supplierName,
    purchase_date: purchaseDate(body.purchase_date),
    purchase_price: money(body.purchase_price),
    freight_cost: money(body.freight_cost ?? 0),
    manifest: body.manifest ?? null,
    notes: body.notes ?? null
  });

  return {
    ...row,
    purchase_price: asMoney(row.purchase_price),
    freight_cost: asMoney(row.freight_cost)
  };
};

export const createAcquisition = async (businessId: number, body: CreateAcquisitionRequest) =>
  withBusiness(businessId, () => db.transaction(async (tx) => {
    const supplierName = await getSupplierName(tx, businessId, body.supplier_name);
    const acquisition = await insertAcquisition(tx, businessId, body, supplierName);
    const pricedLines = allocateAcquisitionCosts(body.purchase_price, body.freight_cost ?? 0, body.items ?? []);
    const items = await createItems(tx, businessId, expandItemLines(pricedLines, acquisition.id));
    return { ...acquisition, items };
  }));

const direction = <Result>(column: { asc(): Result; desc(): Result }, order: SortOrder): Result =>
  order === 'desc' ? column.desc() : column.asc();

const sortAcquisitions = (
  query: typeof db.orm.public.Acquisition,
  sort: AcquisitionListQuery['sort'],
  order: SortOrder
): typeof db.orm.public.Acquisition => {
  switch (sort) {
    case 'supplier_name':
      return query
        .orderBy((acquisition) => direction(acquisition.supplier_name, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'purchase_date':
      return query
        .orderBy((acquisition) => direction(acquisition.purchase_date, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'purchase_price':
      return query
        .orderBy((acquisition) => direction(acquisition.purchase_price, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'freight_cost':
      return query
        .orderBy((acquisition) => direction(acquisition.freight_cost, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'notes':
      return query
        .orderBy((acquisition) => direction(acquisition.notes, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'created_at':
      return query
        .orderBy((acquisition) => direction(acquisition.created_at, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'updated_at':
      return query
        .orderBy((acquisition) => direction(acquisition.updated_at, order))
        .orderBy((acquisition) => direction(acquisition.id, order));
    case 'id':
      return query.orderBy((acquisition) => direction(acquisition.id, order));
    default:
      return query
        .orderBy((acquisition) => direction(acquisition.id, order))
        .orderBy((acquisition) => direction(acquisition.created_at, order));
  }
};

export const getAcquisitions = async (
  businessId: number,
  filter: AcquisitionListQuery = {}
): Promise<AcquisitionPage> => withBusiness(businessId, async () => {
  let query = db.orm.public.Acquisition.where({ business_id: businessId });

  const id = filter.id;
  if (id !== undefined) {
    query = query.where((acquisition) => acquisition.id.eq(id));
    const found = await query.first();
    if (!found) throw new Error(acquisitionNotFoundMessage);
  }

  const supplierName = filter.supplier_name;
  if (supplierName !== undefined) {
    query = query.where((acquisition) => acquisition.supplier_name.ilike(`%${escapeLike(supplierName)}%`));
  }

  const purchaseDateFilter = filter.purchase_date;
  if (purchaseDateFilter !== undefined) {
    const start = purchaseDate(purchaseDateFilter);
    const endDate = new Date(purchaseDateFilter);
    endDate.setUTCDate(endDate.getUTCDate() + 1);
    const end = purchaseDate(endDate);
    query = query
      .where((acquisition) => acquisition.purchase_date.gte(start))
      .where((acquisition) => acquisition.purchase_date.lt(end));
  }

  const notes = filter.notes;
  if (notes !== undefined) query = query.where((acquisition) => acquisition.notes.ilike(`%${escapeLike(notes)}%`));

  const highest = await query.aggregate((agg) => ({
    highest_purchase_price: agg.max('purchase_price'),
    highest_freight_cost: agg.max('freight_cost')
  }));

  const highestPurchasePrice = highest.highest_purchase_price === null ? 0 : asMoney(highest.highest_purchase_price);
  const highestFreightCost = highest.highest_freight_cost === null ? 0 : asMoney(highest.highest_freight_cost);

  const purchasePrice = filter.purchase_price;
  if (purchasePrice !== undefined) {
    query = query.where((acquisition) => acquisition.purchase_price.gte(purchasePrice.toFixed(2)));
  }

  const purchasePriceMax = filter.purchase_price_max;
  if (purchasePriceMax !== undefined) {
    query = query.where((acquisition) => acquisition.purchase_price.lte(purchasePriceMax.toFixed(2)));
  }

  const freightCost = filter.freight_cost;
  if (freightCost !== undefined) {
    query = query.where((acquisition) => acquisition.freight_cost.gte(freightCost.toFixed(2)));
  }

  const freightCostMax = filter.freight_cost_max;
  if (freightCostMax !== undefined) {
    query = query.where((acquisition) => acquisition.freight_cost.lte(freightCostMax.toFixed(2)));
  }

  const sorted = sortAcquisitions(query, filter.sort, filter.order ?? 'asc');

  const paginated = filter.page !== undefined || filter.page_size !== undefined;
  if (!paginated) {
    const acquisitions = asAcquisitions(await sorted.all());
    return {
      acquisitions,
      page: 1,
      page_size: acquisitions.length,
      total_items: acquisitions.length,
      highest_purchase_price: highestPurchasePrice,
      highest_freight_cost: highestFreightCost
    };
  }

  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(Math.max(1, filter.page_size ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const counted = await query.aggregate((agg) => ({ total_items: agg.count() }));
  const rows = await sorted.offset((page - 1) * pageSize).limit(pageSize).all();

  return {
    acquisitions: asAcquisitions(rows),
    page,
    page_size: pageSize,
    total_items: counted.total_items,
    highest_purchase_price: highestPurchasePrice,
    highest_freight_cost: highestFreightCost
  };
});
