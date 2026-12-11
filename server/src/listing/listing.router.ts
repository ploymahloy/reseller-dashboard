import { Router, type Request, type Response } from 'express';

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
import { CreateListingRequestSchema, UpdateListingRequestSchema } from './listing.schema.js';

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
  if (error instanceof ActiveListingRequiresUrlError) {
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
    const listing = await createListing(parsed.data);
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
    await updateListing(id, parsed.data);
    try {
      await reviseListing(id);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
    }
    const listing = await getListing(id);
    res.status(200).json(listing);
  } catch (error) {
    sendListingError(res, error);
  }
});

const postAction = (action: (id: number) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    const id = listingId(req.params['id']);
    if (id === null) {
      res.status(400).json({ error: 'Listing ID is required.' });
      return;
    }
    const listing = await action(id);
    res.status(200).json(listing);
  } catch (error) {
    sendListingError(res, error);
  }
};

listingRouter.post('/:id/end', postAction((id) => endOnMarketplace(id)));
listingRouter.post('/:id/sold', postAction((id) => completeSale(id)));
listingRouter.post('/:id/confirm', postAction(confirmListingEnded));
listingRouter.post('/:id/publish', postAction((id) => publishListing(id)));
listingRouter.post('/:id/retry', postAction((id) => retryListing(id)));
