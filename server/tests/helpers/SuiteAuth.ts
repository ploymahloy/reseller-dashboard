import { hashPassword } from '@/auth/password.js';
import { SESSION_MAX_AGE_MS, createSessionToken, hashSessionToken } from '@/auth/session.js';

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
  const business = await db.orm.public.Business.create({ name: `Suite ${stamp}` });
  const user = await db.orm.public.User.create({
    business_id: business.id,
    email: `suite-${stamp}@example.invalid`,
    password_hash: await hashPassword('suite-password')
  });
  const token = createSessionToken();
  await db.orm.public.Session.create({
    user_id: user.id,
    token_hash: hashSessionToken(token),
    expires_at: new Date(Date.now() + SESSION_MAX_AGE_MS)
  });

  suiteCookie = `sid=${token}`;
  suiteUserId = user.id;
  suiteBusinessId = business.id;
};

export const removeSuiteAuth = async () => {
  if (suiteUserId !== null) {
    await db.orm.public.Session.where({ user_id: suiteUserId }).deleteAll();
    await db.orm.public.User.where({ id: suiteUserId }).delete();
  }
  if (suiteBusinessId !== null) {
    await db.orm.public.Business.where({ id: suiteBusinessId }).delete();
  }
  suiteCookie = null;
  suiteUserId = null;
  suiteBusinessId = null;
};
