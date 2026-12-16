import { SqlQueryError } from '@prisma/orm-family-sql/errors';

import { db } from '@/prisma/db.js';

import type {
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  RegisteredUser,
  SessionView
} from './auth.schema.js';
import {
  duplicateEmailMessage,
  invalidCredentialsMessage,
  namedError,
  wrongPasswordMessage
} from './auth.errors.js';
import { hashPassword, verifyPassword } from './password.js';
import { SESSION_MAX_AGE_MS, createSessionToken, hashSessionToken } from './session.js';
import { withBusiness } from './tenant.js';

export const registerUser = async (body: RegisterRequest): Promise<RegisteredUser> => {
  const passwordHash = await hashPassword(body.password);

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(tx.raw.sql`SELECT app_open_user(${body.email})`.affectedCount().build());
      const existing = await tx.orm.public.User.where({ email: body.email }).first();
      if (existing) throw namedError('DuplicateEmailError', duplicateEmailMessage);
      await tx.execute(tx.raw.sql`SELECT app_insert_business(${body.business_name})`.affectedCount().build());
      const business = await tx.orm.public.Business.first();
      if (!business) throw new Error('Failed to create business.');
      const user = await tx.orm.public.User.create({
        business_id: business.id,
        email: body.email,
        password_hash: passwordHash
      });

      return {
        id: user.id,
        email: user.email,
        business_id: business.id,
        business_name: business.name
      };
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'DuplicateEmailError') throw error;
    if (SqlQueryError.is(error) && error.sqlState === '23505') {
      throw namedError('DuplicateEmailError', duplicateEmailMessage);
    }
    throw error;
  }
};

export const loginUser = async (body: LoginRequest): Promise<{ token: string } & SessionView> => {
  const token = createSessionToken();
  return db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql`SELECT app_open_user(${body.email})`.affectedCount().build());
    const user = await tx.orm.public.User.where({ email: body.email }).first();
    if (!user || !(await verifyPassword(body.password, user.password_hash))) {
      throw namedError('InvalidCredentialsError', invalidCredentialsMessage);
    }

    const business = await tx.orm.public.Business.where({ id: user.business_id }).first();
    if (!business) throw new Error('Business does not exist.');

    await tx.orm.public.Session.where({ user_id: user.id }).deleteAll();
    await tx.orm.public.Session.create({
      user_id: user.id,
      token_hash: hashSessionToken(token),
      expires_at: new Date(Date.now() + SESSION_MAX_AGE_MS)
    });

    return { token, email: user.email, business_name: business.name };
  });
};

export const readSession = async (
  token: string
): Promise<(SessionView & { user_id: number; business_id: number }) | null> => {
  const tokenHash = hashSessionToken(token);
  return db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql`SELECT app_open_session(${tokenHash})`.affectedCount().build());
    const row = await tx.orm.public.Session.where({ token_hash: tokenHash }).first();
    if (!row || row.expires_at.getTime() <= Date.now()) {
      if (row) await tx.orm.public.Session.where({ id: row.id }).delete();
      return null;
    }
    const user = await tx.orm.public.User.where({ id: row.user_id }).first();
    if (!user) return null;
    const business = await tx.orm.public.Business.where({ id: user.business_id }).first();
    if (!business) return null;
    return {
      user_id: user.id,
      business_id: user.business_id,
      email: user.email,
      business_name: business.name
    };
  });
};

export const logoutSession = async (token: string): Promise<void> => {
  const tokenHash = hashSessionToken(token);
  await db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql`SELECT app_open_session(${tokenHash})`.affectedCount().build());
    await tx.orm.public.Session.where({ token_hash: tokenHash }).deleteAll();
  });
};

export const changePassword = async (
  businessId: number,
  userId: number,
  body: ChangePasswordRequest
): Promise<void> =>
  withBusiness(businessId, async () => {
    const user = await db.orm.public.User.where({ id: userId }).first();
    if (!user || !(await verifyPassword(body.current_password, user.password_hash))) {
      throw namedError('WrongPasswordError', wrongPasswordMessage);
    }

    const passwordHash = await hashPassword(body.new_password);
    await db.transaction(async (tx) => {
      await tx.orm.public.User.where({ id: userId }).update({ password_hash: passwordHash });
      await tx.orm.public.Session.where({ user_id: userId }).deleteAll();
    });
  });
