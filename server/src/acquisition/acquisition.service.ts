import { createItems, expandItemLines } from '@/item/item.service.js';
import { db, type Tx } from '@/prisma/db.js';

import { getSupplierName } from '@/supplier/supplier.service.js';
import type { SortOrder } from '@/shared/schema.js';
import type { AcquisitionListQuery, CreateAcquisitionRequest } from './acquisition.schema.js';
import { asMoney } from '@/shared/utils.js';

const money = (value: number) => value.toFixed(2);
const purchaseDate = (value: Date) => value.toISOString().slice(0, 10);

const manifestJson = (rows: CreateAcquisitionRequest['manifest']) => {
  if (rows == null) return null;
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).filter((entry): entry is [string, string | number | boolean | null] => entry[1] !== undefined)
    )
  );
};

const insertAcquisition = async (tx: Tx, body: CreateAcquisitionRequest, supplierName: string) => {
  const row = await tx.orm.public.Acquisition.create({
    supplier_name: supplierName,
    purchase_date: purchaseDate(body.purchase_date),
    purchase_price: money(body.purchase_price),
    freight_cost: money(body.freight_cost ?? 0),
    manifest: manifestJson(body.manifest),
    notes: body.notes ?? null
  });

  return {
    ...row,
    purchase_price: asMoney(row.purchase_price),
    freight_cost: asMoney(row.freight_cost)
  };
};

export const createAcquisition = async (body: CreateAcquisitionRequest) => {
  return db.transaction(async (tx) => {
    const supplierName = await getSupplierName(tx, body.supplier_name);
    const acquisition = await insertAcquisition(tx, body, supplierName);
    const items = await createItems(tx, expandItemLines(body.items ?? [], acquisition.id));
    return { ...acquisition, items };
  });
};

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

export const getAcquisitions = async (filter: AcquisitionListQuery = {}) => {
  const query = sortAcquisitions(db.orm.public.Acquisition, filter.sort, filter.order ?? 'asc');
  return query.all();
};
