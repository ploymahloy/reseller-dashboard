import { describe, expect, it } from 'vitest';

import { bindTenant } from '@/auth/tenant.js';

import { db, uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';

describe('joined transactions', () => {
  it('joins nested db.transaction into the outer rollback tx', async () => {
    const stamp = uniqueStamp();
    const name = `Join Probe ${stamp}`;

    await withRollback(async (outer) => {
      const nested = await db.transaction(async (inner) => inner);
      expect(nested).toBe(outer);

      const businessId = getSuiteBusinessId();
      await bindTenant(outer, businessId);
      await outer.orm.public.Supplier.create({ business_id: businessId, name });
      const found = await db.transaction(async (tx) =>
        tx.orm.public.Supplier.where({ business_id: businessId, name }).first()
      );
      expect(found?.name).toBe(name);
    });

    const after = await db.orm.public.Supplier.where({ name }).first();
    expect(after).toBeNull();
  });
});
