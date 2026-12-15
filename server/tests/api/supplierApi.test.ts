import { describe, expect, it } from 'vitest';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

describe('supplier API', () => {
  it('creates and lists suppliers and rejects duplicates over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Mixed ${stamp}`;
    const wild = `100%_off_${stamp}`;
    const decoy = `100ZZZ_off_${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      const before = await apiRequest(baseUrl, 'GET', '/suppliers');
      expect(before.status).toBe(200);
      const beforeNames = before.json satisfies string[];

      await withRollback(async (tx) => {
        const created = await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical });
        expect(created.status).toBe(201);
        expect(created.json).toMatchObject({ name: canonical });
        expect(typeof (created.json satisfies { created_at: string }).created_at).toBe('string');
        expect(typeof (created.json satisfies { updated_at: string }).updated_at).toBe('string');

        await apiRequest(baseUrl, 'POST', '/suppliers', { name: wild });
        await apiRequest(baseUrl, 'POST', '/suppliers', { name: decoy });

        const listed = await apiRequest(baseUrl, 'GET', '/suppliers');
        expect(listed.status).toBe(200);
        expect(listed.json).toEqual(expect.arrayContaining([canonical, wild, decoy]));

        await tx.execute(tx.raw.sql`SAVEPOINT supplier_duplicate`.affectedCount().build());
        const duplicate = await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical.toUpperCase() });
        expect(duplicate.status).toBe(409);
        await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT supplier_duplicate`.affectedCount().build());

        const afterDuplicate = await apiRequest(baseUrl, 'GET', '/suppliers');
        expect(
          (afterDuplicate.json satisfies string[]).filter((name) => name.toLowerCase() === canonical.toLowerCase())
        ).toHaveLength(1);
      });

      const after = await apiRequest(baseUrl, 'GET', '/suppliers');
      expect(after.json).not.toEqual(expect.arrayContaining([canonical, wild, decoy]));
      expect(after.json).toEqual(beforeNames);
    });
  });

  it('rolls back a POST /suppliers created via HTTP', async () => {
    const name = `Harness ${uniqueStamp()}`;
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const created = await apiRequest(baseUrl, 'POST', '/suppliers', { name });
        expect(created.status).toBe(201);
        const listed = await apiRequest(baseUrl, 'GET', '/suppliers');
        expect(listed.json).toEqual(expect.arrayContaining([name]));
      });
      const after = await apiRequest(baseUrl, 'GET', '/suppliers');
      expect(after.json).not.toEqual(expect.arrayContaining([name]));
    });
  });
});
