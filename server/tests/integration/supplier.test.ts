import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { describe, expect, it } from 'vitest';

import {
  createSupplier,
  getSupplierName,
  isSupplierNotFoundError,
  listSupplierNames
} from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';

describe('supplier', () => {
  it('creates, resolves, and lists suppliers inside a rolled-back transaction', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Mixed ${stamp}`;
    const wild = `100%_off_${stamp}`;
    const decoy = `100ZZZ_off_${stamp}`;

    const beforeNames = await listSupplierNames();

    await withRollback(async (tx) => {
      const created = await createSupplier({ name: canonical });
      expect(created.name).toBe(canonical);
      expect(created.created_at).toBeInstanceOf(Date);
      expect(created.updated_at).toBeInstanceOf(Date);

      const resolved = await getSupplierName(tx, canonical.toLowerCase());
      expect(resolved).toBe(canonical);

      const wildRow = await createSupplier({ name: wild });
      await createSupplier({ name: decoy });
      const wildResolved = await getSupplierName(tx, wild.toUpperCase());
      expect(wildResolved).toBe(wildRow.name);

      let missing = false;
      try {
        await getSupplierName(tx, `missing-${stamp}`);
      } catch (error) {
        missing = isSupplierNotFoundError(error);
      }
      expect(missing).toBe(true);

      const names = await listSupplierNames();
      expect(names).toEqual(expect.arrayContaining([canonical, wild, decoy]));

      await tx.execute(tx.raw.sql`SAVEPOINT supplier_duplicate`.affectedCount().build());
      try {
        await createSupplier({ name: canonical.toUpperCase() });
        throw new Error('duplicate supplier insert succeeded');
      } catch (error) {
        if (error instanceof Error && error.message === 'duplicate supplier insert succeeded') throw error;
        expect(SqlQueryError.is(error) && error.sqlState === '23505').toBe(true);
        await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT supplier_duplicate`.affectedCount().build());
      }

      const namesAfterDuplicate = await listSupplierNames();
      expect(namesAfterDuplicate.filter((name) => name.toLowerCase() === canonical.toLowerCase())).toHaveLength(1);
    });

    const afterNames = await listSupplierNames();
    expect(afterNames).not.toEqual(expect.arrayContaining([canonical, wild, decoy]));
    expect(afterNames).toEqual(beforeNames);
  });
});
