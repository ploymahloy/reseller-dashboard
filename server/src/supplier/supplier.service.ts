import { withBusiness } from '@/auth/tenant.js';
import { db, type Tx } from '@/prisma/db.js';
import type { CreateSupplierRequest, Supplier } from 'shared/supplier.schema';

const supplierNotFoundMessage = 'Supplier does not exist.';

const escapeIlike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export const isSupplierNotFoundError = (error: unknown): error is Error =>
  error instanceof Error && error.message === supplierNotFoundMessage;

export const listSupplierNames = async (businessId: number): Promise<string[]> =>
  withBusiness(businessId, async () => {
    const rows = await db.orm.public.Supplier.where({ business_id: businessId }).select('name').all();
    return rows.map((row) => row.name);
  });

export const getSupplierName = async (tx: Tx, businessId: number, requestedName: string): Promise<string> => {
  const found = await tx.orm.public.Supplier
    .select('name')
    .where({ business_id: businessId })
    .where((supplier) => supplier.name.ilike(escapeIlike(requestedName)))
    .first();
  if (found) return found.name;

  throw new Error(supplierNotFoundMessage);
};

const insertSupplier = async (tx: Tx, businessId: number, body: CreateSupplierRequest): Promise<Supplier> => {
  await tx.execute(tx.raw.sql`SAVEPOINT supplier_insert`.affectedCount().build());
  try {
    const created = await tx.orm.public.Supplier.create({ business_id: businessId, name: body.name });
    await tx.execute(tx.raw.sql`RELEASE SAVEPOINT supplier_insert`.affectedCount().build());
    return created;
  } catch (error) {
    await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT supplier_insert`.affectedCount().build());
    throw error;
  }
};

export const createSupplier = async (businessId: number, body: CreateSupplierRequest): Promise<Supplier> =>
  withBusiness(businessId, () => db.transaction(async (tx) => insertSupplier(tx, businessId, body)));
