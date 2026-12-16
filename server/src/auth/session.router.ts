import { Router, type Request, type Response } from 'express';

import { ChangePasswordRequest, LoginRequest } from './auth.schema.js';
import { isInvalidCredentialsError, isWrongPasswordError } from './auth.errors.js';
import { changePassword, loginUser, logoutSession, readSession } from './auth.service.js';
import { requestBusinessId } from './require-session.js';
import { SESSION_COOKIE, clearSessionCookie, readCookie, setSessionCookie } from './session.js';

export const sessionRouter = Router();

sessionRouter.post('/', async (req: Request, res: Response) => {
  const parsed = LoginRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
    return;
  }

  try {
    const session = await loginUser(parsed.data);
    setSessionCookie(res, session.token);
    res.status(200).json({ email: session.email, business_name: session.business_name });
  } catch (error) {
    if (isInvalidCredentialsError(error)) {
      res.status(401).json({ error: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to log in.' });
  }
});

sessionRouter.get('/', async (req: Request, res: Response) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const session = await readSession(token);
  if (!session) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  res.status(200).json({ email: session.email, business_name: session.business_name });
});

sessionRouter.delete('/', async (req: Request, res: Response) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await logoutSession(token);
  clearSessionCookie(res);
  res.status(204).end();
});

sessionRouter.post('/password', async (req: Request, res: Response) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const session = await readSession(token);
  if (!session) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const parsed = ChangePasswordRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
    return;
  }

  try {
    await changePassword(requestBusinessId(req), session.user_id, parsed.data);
    clearSessionCookie(res);
    res.status(204).end();
  } catch (error) {
    if (isWrongPasswordError(error)) {
      res.status(401).json({ error: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});
