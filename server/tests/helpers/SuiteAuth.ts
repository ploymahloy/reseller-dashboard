import { hashPassword } from '@/auth/password.js';
import { SESSION_MAX_AGE_MS, createSessionToken, hashSessionToken } from '@/auth/session.js';
import { withBusiness } from '@/auth/tenant.js';

import { db, uniqueStamp } from './db.js';

let suiteCookie: string | null = null;
let suiteUserId: number | null = null;
let suiteBusinessId: number | null = null;

export const getSuiteCookie = () => suiteCookie;

export const getSuiteBusinessId = () => {
  if (suiteBusinessId === null) throw new Error('Suite business is not ready.');
  return suiteBusinessId;
};

export const ensureSuiteAuth = async () => {
  if (suiteCookie) return;

  const stamp = uniqueStamp();
  const token = createSessionToken();
  await db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql`SELECT app_insert_business(${`Suite ${stamp}`})`.affectedCount().build());
    const business = await tx.orm.public.Business.first();
    if (!business) throw new Error('Failed to create business.');
    const user = await tx.orm.public.User.create({
      business_id: business.id,
      email: `suite-${stamp}@example.invalid`,
      password_hash: await hashPassword('suite-password')
    });
    await tx.orm.public.Session.create({
      user_id: user.id,
      token_hash: hashSessionToken(token),
      expires_at: new Date(Date.now() + SESSION_MAX_AGE_MS)
    });
    suiteUserId = user.id;
    suiteBusinessId = business.id;
  });

  suiteCookie = `sid=${token}`;
};

export const removeSuiteAuth = async () => {
  if (suiteBusinessId !== null) {
    const businessId = suiteBusinessId;
    const userId = suiteUserId;
    await withBusiness(businessId, async () => {
      if (userId !== null) {
        await db.orm.public.Session.where({ user_id: userId }).deleteAll();
        await db.orm.public.User.where({ id: userId }).delete();
      }
      await db.orm.public.Business.where({ id: businessId }).delete();
    });
  }
  suiteCookie = null;
  suiteUserId = null;
  suiteBusinessId = null;
};
