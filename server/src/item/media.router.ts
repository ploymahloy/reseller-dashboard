import { Router, type Request, type Response } from 'express';

import { requestBusinessId } from '@/auth/require-session.js';
import { withBusiness } from '@/auth/tenant.js';
import { db } from '@/prisma/db.js';

import { isSafeStorageKey, readStoredImage } from './image.store.js';
import { verifyMediaSignature } from './media-signature.js';

export const mediaRouter = Router();

const queryText = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

const businessIdFromSignature = (value: string) => {
  if (!/^\d+$/.test(value)) return null;
  const businessId = Number(value);
  if (!Number.isSafeInteger(businessId)) return null;
  return businessId;
};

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

  const b = queryText(req.query['b']);
  const exp = queryText(req.query['exp']);
  const sig = queryText(req.query['sig']);
  let businessId: number;

  if (b !== null && exp !== null && sig !== null) {
    const signedBusinessId = businessIdFromSignature(b);
    if (
      signedBusinessId === null
      || !verifyMediaSignature({ businessId: signedBusinessId, storageKey, exp, sig })
    ) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    businessId = signedBusinessId;
  } else if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  } else {
    businessId = requestBusinessId(req);
  }

  const image = await withBusiness(businessId, () =>
    db.orm.public.ItemImage.where({ storage_key: storageKey, business_id: businessId }).first()
  );
  if (!image) {
    res.status(404).json({ error: 'Image does not exist.' });
    return;
  }

  const stored = await readStoredImage(storageKey);
  if (!stored) {
    res.status(404).json({ error: 'Image does not exist.' });
    return;
  }

  res.setHeader('Content-Type', stored.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=900');
  res.status(200).send(stored.bytes);
});
