import { setTestTransaction } from '@/auth/tenant.js';
import { db, runWithActiveTx, type Tx } from '@/prisma/db.js';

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

export const uniqueStamp = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const sameUtcDay = (left: Date, right: Date) =>
  left.getUTCFullYear() === right.getUTCFullYear() &&
  left.getUTCMonth() === right.getUTCMonth() &&
  left.getUTCDate() === right.getUTCDate();

export { db };
