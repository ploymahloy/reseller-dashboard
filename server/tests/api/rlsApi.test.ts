import { describe, expect, it } from 'vitest';

import { readSession } from '@/auth/auth.service.js';
import { bindTenant } from '@/auth/tenant.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { apiRequest, cookieHeader, createTestApp, withTestServer } from '../helpers/http.js';

const cookieValue = (cookie: string) => {
  const prefix = 'sid=';
  return cookie.startsWith(prefix) ? cookie.slice(prefix.length) : cookie;
};

const registerAndLogin = async (baseUrl: string, stamp: string, label: string) => {
  const email = `${label}-${stamp}@example.com`;
  const created = await apiRequest(baseUrl, 'POST', '/users', {
    email,
    password: 'correct-horse',
    business_name: `${label} ${stamp}`
  }, { cookie: '' });
  expect(created.status).toBe(201);

  const login = await apiRequest(baseUrl, 'POST', '/session', {
    email,
    password: 'correct-horse'
  }, { cookie: '' });
  expect(login.status).toBe(200);
  const cookie = cookieHeader(login.headers.get('set-cookie'));
  expect(cookie).toBeTruthy();
  return cookie ?? '';
};

describe('rls API', () => {
  it('hides other businesses when the app role queries with no business filter', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const cookieA = await registerAndLogin(baseUrl, stamp, 'rls-a');
        const cookieB = await registerAndLogin(baseUrl, stamp, 'rls-b');
        const nameA = `Alpha ${stamp}`;
        const nameB = `Beta ${stamp}`;
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: nameA }, { cookie: cookieA })).status).toBe(201);
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: nameB }, { cookie: cookieB })).status).toBe(201);

        const unbound = await tx.orm.public.Supplier.select('name').all();
        expect(unbound.map((row) => row.name)).not.toEqual(expect.arrayContaining([nameA, nameB]));

        const session = await readSession(cookieValue(cookieA));
        await bindTenant(tx, session!.business_id);
        const bound = await tx.orm.public.Supplier.select('name').all();
        expect(bound.map((row) => row.name)).toEqual([nameA]);
      });
    });
  });
});
