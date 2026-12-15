import { Router, type Request, type Response } from 'express';

import { RegisterRequest } from './auth.schema.js';
import { isDuplicateEmailError } from './auth.errors.js';
import { registerUser } from './auth.service.js';

export const userRouter = Router();

userRouter.post('/', async (req: Request, res: Response) => {
  const parsed = RegisterRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
    return;
  }

  try {
    const created = await registerUser(parsed.data);
    res.status(201).json(created);
  } catch (error) {
    if (isDuplicateEmailError(error)) {
      res.status(409).json({ error: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create account.' });
  }
});
