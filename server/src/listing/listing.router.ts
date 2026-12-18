import { Router, type Request, type Response } from 'express';

import { requestBusinessId } from '@/auth/require-session.js';
import { endOnMarketplace, publishListing, retryListing, reviseListing, completeSale, PublishBlockedError } from '../marketplace/publish.js';
import {
  ActiveListingRequiresUrlError,
  DuplicateListingPlatformError,
  ListingNotFoundError,
  confirmListingEnded,
  createListing,
  getListing,
  updateListing
} from './listing.service.js';
import { CreateListingRequestSchema, MarkListingSoldRequestSchema, UpdateListingRequestSchema } from 'shared/listing.schema';

const listingId = (value: string | string[] | undefined): number | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw.trim() === '') return null;
  const id = Number(raw);
  return Number.isInteger(id) ? id : null;
};

const sendListingError = (res: Response, error: unknown) => {
  if (error instanceof ListingNotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof DuplicateListingPlatformError) {
    res.status(409).json({ error: error.message });
    return;
  }
  if (
    error instanceof ActiveListingRequiresUrlError ||
    (error instanceof Error && error.message === 'A sold item requires a sold price.')
  ) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof PublishBlockedError || (error instanceof Error && (
    error.message.startsWith('Add an https image') ||
    error.message.startsWith('Choose ') ||
    error.message.startsWith('Save ') ||
    error.message.includes('rejected') ||
    error.message.includes('did not')
  ))) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof Error && error.message === 'Item does not exist') {
    res.status(404).json({ error: error.message });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Failed to update listing.' });
};

export const itemListingRouter = Router({ mergeParams: true });

itemListingRouter.post('/', async (req: Request, res: Response) => {
  try {
    const itemId = listingId(req.params['itemId']);
    if (itemId === null) {
      res.status(400).json({ error: 'Item ID is required.' });
      return;
    }
    const parsed = CreateListingRequestSchema.safeParse({
      ...(typeof req.body === 'object' && req.body !== null ? req.body : {}),
      item_id: itemId
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
      return;
    }
    const listing = await createListing(requestBusinessId(req), parsed.data);
    res.status(200).json(listing);
  } catch (error) {
    sendListingError(res, error);
  }
});

export const listingRouter = Router();

listingRouter.patch('/:id', async (req: Request, res: Response) => {
  try {
    const id = listingId(req.params['id']);
    if (id === null) {
      res.status(400).json({ error: 'Listing ID is required.' });
      return;
    }
    const parsed = UpdateListingRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
      return;
    }
    const businessId = requestBusinessId(req);
    await updateListing(businessId, id, parsed.data);
    try {
      await reviseListing(businessId, id);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
    }
    const listing = await getListing(businessId, id);
    res.status(200).json(listing);
  } catch (error) {
    sendListingError(res, error);
  }
});

const postAction = (
  action: (businessId: number, id: number) => Promise<unknown>
) => async (req: Request, res: Response) => {
  try {
    const id = listingId(req.params['id']);
    if (id === null) {
      res.status(400).json({ error: 'Listing ID is required.' });
      return;
    }
    const listing = await action(requestBusinessId(req), id);
    res.status(200).json(listing);
  } catch (error) {
    sendListingError(res, error);
  }
};

listingRouter.post('/:id/end', postAction((businessId, id) => endOnMarketplace(businessId, id)));
listingRouter.post('/:id/sold', async (req: Request, res: Response) => {
  try {
    const id = listingId(req.params['id']);
    if (id === null) {
      res.status(400).json({ error: 'Listing ID is required.' });
      return;
    }
    const parsed = MarkListingSoldRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'A sold item requires a sold price.', issues: parsed.error.issues });
      return;
    }
    const listing = await completeSale(requestBusinessId(req), id, undefined, {}, parsed.data.sold_price);
    res.status(200).json(listing);
  } catch (error) {
    sendListingError(res, error);
  }
});
listingRouter.post('/:id/confirm', postAction((businessId, id) => confirmListingEnded(businessId, id)));
listingRouter.post('/:id/publish', postAction((businessId, id) => publishListing(businessId, id)));
listingRouter.post('/:id/retry', postAction((businessId, id) => retryListing(businessId, id)));
