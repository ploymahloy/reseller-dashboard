import { assignTestTransaction, db, type Tx } from '@/prisma/db.js';

export const setTestTransaction = (tx: Tx | null) => {
  assignTestTransaction(tx);
};

export const bindTenant = async (tx: Tx, businessId: number) => {
  if (!Number.isInteger(businessId) || businessId <= 0) throw new Error('Business is required.');
  await tx.execute(
    tx.raw.sql`SELECT set_config('app.business_id', ${String(businessId)}, true)`.affectedCount().build()
  );
};

type RowStatement = ReturnType<Tx['raw']['sql']>;
type RowSpec = Parameters<RowStatement['returnsRow']>[0];

export const queryRows = async <Spec extends RowSpec>(
  tx: Tx,
  statement: RowStatement,
  spec: Spec
) => tx.query(statement.returnsRow(spec).build()).toArray();

export const withBusiness = async <T>(businessId: number, fn: () => Promise<T>): Promise<T> =>
  db.transaction(async (tx) => {
    await bindTenant(tx, businessId);
    return fn();
  });
