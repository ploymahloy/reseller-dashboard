import { createHash, randomBytes } from 'node:crypto';

import type { Request, Response } from 'express';

export const SESSION_COOKIE = 'sid';
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const hashSessionToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const createSessionToken = () => randomBytes(32).toString('base64url');

export const readCookie = (req: Request, name: string): string | null => {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === name) return rest.join('=') || null;
  }
  return null;
};

const cookieBase = () => {
  const secure = process.env['NODE_ENV'] === 'production' ? '; Secure' : '';
  return `HttpOnly; SameSite=Lax; Path=/${secure}`;
};

export const setSessionCookie = (res: Response, token: string) => {
  const maxAge = Math.floor(SESSION_MAX_AGE_MS / 1000);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; ${cookieBase()}; Max-Age=${maxAge}`);
};

export const clearSessionCookie = (res: Response) => {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieBase()}; Max-Age=0`);
};
