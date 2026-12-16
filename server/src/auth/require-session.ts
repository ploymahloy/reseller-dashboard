import type { NextFunction, Request, Response } from 'express';

import { readSession } from './auth.service.js';
import { SESSION_COOKIE, readCookie } from './session.js';

export type RequestAuth = {
  userId: number;
  businessId: number;
};

declare global {
  namespace Express {
    interface Request {
      auth?: RequestAuth;
    }
  }
}

const queryText = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

const isSignedMediaRequest = (req: Request) => {
  if (req.method !== 'GET' || !req.path.startsWith('/media/')) return false;
  return queryText(req.query['b']) !== null
    && queryText(req.query['exp']) !== null
    && queryText(req.query['sig']) !== null;
};

const isPublic = (req: Request) => {
  if (req.method === 'POST' && req.path === '/users') return true;
  if (req.method === 'POST' && req.path === '/session') return true;
  if (isSignedMediaRequest(req)) return true;
  return false;
};

export const requireSession = async (req: Request, res: Response, next: NextFunction) => {
  if (isPublic(req)) {
    next();
    return;
  }

  const token = readCookie(req, SESSION_COOKIE);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const session = await readSession(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  req.auth = { userId: session.user_id, businessId: session.business_id };
  next();
};

export const requestBusinessId = (req: Request): number => {
  const businessId = req.auth?.businessId;
  if (businessId === undefined) throw new Error('Authentication required.');
  return businessId;
};
