import postgres from '@prisma/orm-postgres/runtime';

import { setTestTransaction } from '@/auth/tenant.js';
import { contract, db, runWithActiveTx, type Tx } from '@/prisma/db.js';

const ROLLBACK = Symbol('rollback');

export { runWithActiveTx };

export const withRollback = async <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => {
  let result!: T;
  try {
    await db.transaction(async (tx) => {
      setTestTransaction(tx);
      try {
        result = await fn(tx);
      } finally {
        setTestTransaction(null);
      }
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) throw error;
  }
  return result;
};

/**
 * Opens a migrator transaction (BYPASSRLS) for `prepare`, then SET LOCAL ROLE
 * app_tenant with an empty business id before `fn` — cold app_tenant adopt path.
 */
export const withColdTenantRollback = async <T>(
  prepare: (tx: Tx) => Promise<void>,
  fn: (tx: Tx) => Promise<T>
): Promise<T> => {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is required.');
  const migrator = postgres({ contract, url: databaseUrl });
  let result!: T;
  try {
    await migrator.transaction(async (tx) => {
      const typed = tx as Tx;
      await prepare(typed);
      await typed.execute(typed.raw.sql`SELECT set_config('role', 'app_tenant', true)`.affectedCount().build());
      await typed.execute(typed.raw.sql`SELECT set_config('app.business_id', '', true)`.affectedCount().build());
      setTestTransaction(typed);
      try {
        result = await fn(typed);
      } finally {
        setTestTransaction(null);
      }
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) throw error;
  } finally {
    await migrator.close();
  }
  return result;
};

export const uniqueStamp = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const sameUtcDay = (left: Date, right: Date) =>
  left.getUTCFullYear() === right.getUTCFullYear() &&
  left.getUTCMonth() === right.getUTCMonth() &&
  left.getUTCDate() === right.getUTCDate();

export { db };
