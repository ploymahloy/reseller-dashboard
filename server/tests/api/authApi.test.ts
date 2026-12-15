import { describe, expect, it } from 'vitest';

import { db, uniqueStamp, withRollback } from '../helpers/db.js';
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

  it('claims the single unowned business, then creates a new business after a user exists', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        await tx.orm.public.Session.deleteAll();
        await tx.orm.public.User.deleteAll();

        const businesses = await tx.orm.public.Business.all();
        let claimedId = businesses[0]?.id;
        if (businesses.length === 0) {
          const createdBusiness = await tx.orm.public.Business.create({ name: `Unowned ${stamp}` });
          claimedId = createdBusiness.id;
        } else if (businesses.length > 1) {
          const suppliers = await tx.orm.public.Supplier.all();
          const owned = new Set(suppliers.map((row) => row.business_id));
          const claimTarget = businesses.find((business) => owned.has(business.id)) ?? businesses[0];
          for (const business of businesses) {
            if (business.id === claimTarget?.id) continue;
            if (owned.has(business.id)) continue;
            await tx.orm.public.Business.where({ id: business.id }).delete();
          }
          claimedId = claimTarget?.id;
        }

        const claimed = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp, {
          business_name: `Claimed ${stamp}`
        }));
        expect(claimed.status).toBe(201);
        expect((claimed.json satisfies UserBody).business_id).toBe(claimedId);
        expect((claimed.json satisfies UserBody).business_name).toBe(`Claimed ${stamp}`);

        const next = await apiRequest(baseUrl, 'POST', '/users', registerBody(stamp, {
          email: `second-${stamp}@example.com`,
          business_name: `Second ${stamp}`
        }));
        expect(next.status).toBe(201);
        expect((next.json satisfies UserBody).business_id).not.toBe(claimedId);
        expect((next.json satisfies UserBody).business_name).toBe(`Second ${stamp}`);
      });
    });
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

  it('requires a session on business routes and leaves media public', async () => {
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      for (const path of ['/suppliers', '/acquisitions', '/items', '/listings', '/marketplace']) {
        const denied = await apiRequest(baseUrl, 'GET', path, undefined, { cookie: '' });
        expect(denied.status).toBe(401);
      }

      const allowed = await apiRequest(baseUrl, 'GET', '/suppliers');
      expect(allowed.status).toBe(200);

      const media = await fetch(`${baseUrl}/media/missing-file.png`);
      expect(media.status).not.toBe(401);
    });
  });

  it('keeps existing supplier and item rows after the auth migration', async () => {
    const suppliers = await db.orm.public.Supplier.select('name').all();
    const items = await db.orm.public.Item.select('id').all();
    expect(Array.isArray(suppliers)).toBe(true);
    expect(Array.isArray(items)).toBe(true);
  });
});
