import { Router, type Request, type Response } from 'express';

import { isSafeStorageKey, readStoredImage } from '@/item/image.store.js';

export const mediaRouter = Router();

mediaRouter.get('/:storageKey', async (req: Request, res: Response) => {
  const storageKey = req.params['storageKey'];
  if (typeof storageKey !== 'string' || storageKey.trim() === '') {
    res.status(400).json({ error: 'Storage key is required.' });
    return;
  }

  if (!isSafeStorageKey(storageKey)) {
    res.status(400).json({ error: 'Storage key is invalid.' });
    return;
  }

  const stored = await readStoredImage(storageKey);
  if (!stored) {
    res.status(404).json({ error: 'Image does not exist.' });
    return;
  }

  res.setHeader('Content-Type', stored.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(stored.bytes);
});
