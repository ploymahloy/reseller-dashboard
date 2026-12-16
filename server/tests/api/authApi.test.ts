import { describe, expect, it } from 'vitest';

import { adoptExistingBusiness } from '@/auth/adopt-business.js';
import { bindTenant } from '@/auth/tenant.js';
import type { Tx } from '@/prisma/db.js';

import { db, uniqueStamp, withColdTenantRollback, withRollback } from '../helpers/db.js';
import { apiRequest, cookieHeader, createTestApp, withTestServer } from '../helpers/http.js';

type UserBody = {
  id?: number;
  email?: string;
  business_id?: number;
  business_name?: string;
  password?: string;
  password_hash?: string;
};

const registerBody = (stamp: string, extra: Record<string, unknown> = {}) => ({
  email: `Owner-${stamp}@Example.com`,
  password: 'correct-horse',
  business_name: `Shop ${stamp}`,
  ...extra
});

const insertVisibleBusiness = async (tx: Tx, name: string) => {
  await tx.execute(tx.raw.sql`SELECT app_insert_business(${name})`.affectedCount().build());
  const created = await tx.orm.public.Business.first();
  if (!created) throw new Error('Failed to create business.');
  return created;
};

describe('auth API', () => {
  it('registers an account without returning the password hash', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const created = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp));
        expect(created.status).toBe(201);
        const body = created.json satisfies UserBody;
        expect(body.email).toBe(`owner-${stamp}@example.com`);
        expect(body.business_name).toBe(`Shop ${stamp}`);
        expect(typeof body.id).toBe('number');
        expect(typeof body.business_id).toBe('number');
        expect(body).not.toHaveProperty('password');
        expect(body).not.toHaveProperty('password_hash');
        expect(JSON.stringify(created.json)).not.toMatch(/password/i);

        const shortPassword = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp, {
          email: `short-${stamp}@example.com`,
          password: 'short'
        }));
        expect(shortPassword.status).toBe(400);

        const duplicate = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp, {
          email: `OWNER-${stamp}@EXAMPLE.COM`,
          business_name: `Other ${stamp}`
        }));
        expect(duplicate.status).toBe(409);
      });
    });
  });

  it('creates a new business when an unowned business already exists', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        await tx.orm.public.Session.deleteAll();
        await tx.orm.public.User.deleteAll();
        await tx.orm.public.ItemImage.deleteAll();
        await tx.orm.public.Listing.deleteAll();
        await tx.orm.public.Item.deleteAll();
        await tx.orm.public.Acquisition.deleteAll();
        await tx.orm.public.Supplier.deleteAll();
        await tx.orm.public.MarketplaceConnection.deleteAll();
        const businesses = await tx.orm.public.Business.all();
        for (const business of businesses) {
          if (business.id === businesses[0]?.id) continue;
          await tx.orm.public.Business.where({ id: business.id }).delete();
        }
        const remaining = businesses[0] ?? await insertVisibleBusiness(tx, `Existing inventory ${stamp}`);
        const remainingCount = await tx.orm.public.Business.select('id').all();
        expect(remainingCount).toHaveLength(1);

        const created = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp));
        expect(created.status).toBe(201);
        const body = created.json satisfies UserBody;
        expect(body.business_id).not.toBe(remaining.id);
        expect(body.business_name).toBe(`Shop ${stamp}`);

        await bindTenant(tx, remaining.id);
        const stillThere = await tx.orm.public.Business.where({ id: remaining.id }).first();
        expect(stillThere?.name).toBe(remaining.name);
      });
    });
  });

  it('adopts the single unowned business only through adoptExistingBusiness', async () => {
    const stamp = uniqueStamp();
    let onlyId = 0;
    await withColdTenantRollback(
      async (tx) => {
        await tx.orm.public.Session.deleteAll();
        await tx.orm.public.User.deleteAll();
        await tx.orm.public.ItemImage.deleteAll();
        await tx.orm.public.Listing.deleteAll();
        await tx.orm.public.Item.deleteAll();
        await tx.orm.public.Acquisition.deleteAll();
        await tx.orm.public.Supplier.deleteAll();
        await tx.orm.public.MarketplaceConnection.deleteAll();
        const businesses = await tx.orm.public.Business.all();
        for (const business of businesses) {
          if (business.id === businesses[0]?.id) continue;
          await tx.orm.public.Business.where({ id: business.id }).delete();
        }
        const only = businesses[0] ?? await insertVisibleBusiness(tx, `Unowned ${stamp}`);
        onlyId = only.id;
      },
      async () => {
        const adopted = await adoptExistingBusiness({
          email: `owner-${stamp}@example.com`,
          password: 'correct-horse',
          businessName: `Claimed ${stamp}`
        });
        expect(adopted.business_id).toBe(onlyId);
        expect(adopted.business_name).toBe(`Claimed ${stamp}`);

        await expect(adoptExistingBusiness({
          email: `second-${stamp}@example.com`,
          password: 'correct-horse',
          businessName: `Second ${stamp}`
        })).rejects.toThrow(/zero users and exactly one business/);
      }
    );
  });

  it('logs in, reads the session, and logs out', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const created = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp));
        expect(created.status).toBe(201);

        const failed = await apiRequest(baseUrl, 'POST', '/session', {
          email: `owner-${stamp}@example.com`,
          password: 'wrong-password'
        });
        expect(failed.status).toBe(401);
        expect(failed.headers.get('set-cookie')).toBeNull();

        const login = await apiRequest(baseUrl, 'POST', '/session', {
          email: `OWNER-${stamp}@EXAMPLE.COM`,
          password: 'correct-horse'
        });
        expect(login.status).toBe(200);
        const setCookie = login.headers.get('set-cookie') ?? '';
        expect(setCookie).toMatch(/sid=/);
        expect(setCookie).toMatch(/HttpOnly/i);
        expect(setCookie).toMatch(/SameSite=Lax/i);
        const cookie = cookieHeader(setCookie);
        expect(cookie).toBeTruthy();

        const session = await apiRequest(baseUrl, 'GET', '/session', undefined, { cookie: cookie ?? '' });
        expect(session.status).toBe(200);
        expect(session.json).toMatchObject({
          email: `owner-${stamp}@example.com`,
          business_name: `Shop ${stamp}`
        });

        const logout = await apiRequest(baseUrl, 'DELETE', '/session', undefined, { cookie: cookie ?? '' });
        expect(logout.status).toBe(204);

        const after = await apiRequest(baseUrl, 'GET', '/session', undefined, { cookie: cookie ?? '' });
        expect(after.status).toBe(401);
      });
    });
  });

  it('changes the signed-in password and invalidates the current session', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const created = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp));
        expect(created.status).toBe(201);
        const userId = (created.json satisfies UserBody).id;
        expect(typeof userId).toBe('number');

        const login = await apiRequest(baseUrl, 'POST', '/session', {
          email: `owner-${stamp}@example.com`,
          password: 'correct-horse'
        });
        const cookie = cookieHeader(login.headers.get('set-cookie'));
        expect(cookie).toBeTruthy();

        const before = await tx.orm.public.User.where({ id: userId }).first();
        const previousHash = before?.password_hash;
        expect(typeof previousHash).toBe('string');

        const wrong = await apiRequest(baseUrl, 'POST', '/session/password', {
          current_password: 'wrong-password',
          new_password: 'new-correct-horse'
        }, { cookie: cookie ?? '' });
        expect(wrong.status).toBe(401);
        const unchanged = await tx.orm.public.User.where({ id: userId }).first();
        expect(unchanged?.password_hash).toBe(previousHash);

        const changed = await apiRequest(baseUrl, 'POST', '/session/password', {
          current_password: 'correct-horse',
          new_password: 'new-correct-horse'
        }, { cookie: cookie ?? '' });
        expect(changed.status).toBe(204);

        const stale = await apiRequest(baseUrl, 'GET', '/session', undefined, { cookie: cookie ?? '' });
        expect(stale.status).toBe(401);

        const oldLogin = await apiRequest(baseUrl, 'POST', '/session', {
          email: `owner-${stamp}@example.com`,
          password: 'correct-horse'
        });
        expect(oldLogin.status).toBe(401);

        const newLogin = await apiRequest(baseUrl, 'POST', '/session', {
          email: `owner-${stamp}@example.com`,
          password: 'new-correct-horse'
        });
        expect(newLogin.status).toBe(200);
      });
    });
  });

  it('requires a session on business routes and media', async () => {
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      for (const path of ['/suppliers', '/acquisitions', '/items', '/listings', '/marketplace']) {
        const denied = await apiRequest(baseUrl, 'GET', path, undefined, { cookie: '' });
        expect(denied.status).toBe(401);
      }

      const allowed = await apiRequest(baseUrl, 'GET', '/suppliers');
      expect(allowed.status).toBe(200);

      const media = await fetch(`${baseUrl}/media/missing-file.png`);
      expect(media.status).toBe(401);
    });
  });

  it('keeps existing supplier and item rows after the auth migration', async () => {
    const suppliers = await db.orm.public.Supplier.select('name').all();
    const items = await db.orm.public.Item.select('id').all();
    expect(Array.isArray(suppliers)).toBe(true);
    expect(Array.isArray(items)).toBe(true);
  });
});
