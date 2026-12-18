import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';

import { MAX_IMAGE_BYTES } from '@/item/image.store.js';
import {
  ItemImageLimitError,
  ItemImageNotFoundError,
  ItemImageOrderError,
  appendUploadedImage,
  deleteItemImage,
  listItemImages,
  reorderItemImages,
  replaceItemImages
} from '@/item/image.service.js';
import { requestBusinessId } from '@/auth/require-session.js';
import { db } from '@/prisma/db.js';
import { HttpsUrl } from '@/shared/url.js';
import {
  getItems,
  getItemQuantities,
  updateItem,
  updateItems,
  createItem,
  BatchItemUpdateError
} from './item.service.js';
import {
  ItemListQuerySchema,
  ItemQuantityQuerySchema,
  UpdateItemRequestSchema,
  BatchUpdateItemsRequestSchema,
  CreateItemRequest
} from './item.schema.js';

const itemRuleMessages = new Set([
  'A listed item requires a list price.',
  'A listed item requires a listing URL.',
  'A sold item requires a sold price.'
]);

const itemRuleError = (error: unknown): error is Error =>
  error instanceof Error && itemRuleMessages.has(error.message);

export const itemRouter = Router();

itemRouter.get('/', async (req: Request, res: Response) => {
  try {
    const filter = ItemListQuerySchema.parse(req.query);
    const page = await getItems(requestBusinessId(req), filter);
    res.status(200).json(page);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to return item list.' });
  }
});

itemRouter.get('/quantities', async (req: Request, res: Response) => {
  try {
    const query = ItemQuantityQuerySchema.parse(req.query);
    const quantities = await getItemQuantities(requestBusinessId(req), query.sortOnColumn, query.order);
    res.status(200).json(quantities);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to return item quantities.' });
  }
});

itemRouter.patch('/', async (req: Request, res: Response) => {
  try {
    const parsed = BatchUpdateItemsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
      return;
    }

    const items = await updateItems(requestBusinessId(req), parsed.data.items);
    res.status(200).json({ items });
  } catch (error) {
    if (error instanceof BatchItemUpdateError) {
      const cause = error.cause;
      if (itemRuleError(cause)) {
        res.status(400).json({ error: cause.message, id: error.id });
        return;
      }

      if (SqlQueryError.is(cause) && cause.sqlState === '23514') {
        res.status(400).json({ error: 'Item violates a database constraint.', id: error.id });
        return;
      }

      if (cause instanceof Error && cause.message === 'Item does not exist') {
        res.status(400).json({ error: cause.message, id: error.id });
        return;
      }

      console.error(error);
      res.status(500).json({ error: 'Failed to update items.', id: error.id });
      return;
    }

    console.error(error);
    res.status(500).json({ error: 'Failed to update items.' });
  }
});

const itemIdFrom = (value: string | string[] | undefined): number | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw.trim() === '') return null;
  const id = Number(raw);
  return Number.isInteger(id) ? id : null;
};

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 }
});

itemRouter.get('/:id/images', async (req: Request, res: Response) => {
  const itemId = itemIdFrom(req.params['id']);
  if (itemId === null) {
    res.status(400).json({ error: 'Item ID is required.' });
    return;
  }
  try {
    const gallery = await listItemImages(db, requestBusinessId(req), itemId);
    res.status(200).json(gallery);
  } catch (error) {
    if (error instanceof Error && error.message === 'Item does not exist') {
      res.status(404).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Failed to return item images.' });
  }
});

itemRouter.post('/:id/images', (req: Request, res: Response) => {
  uploadImage.single('file')(req, res, (error: unknown) => {
    void (async () => {
      if (error) {
        const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
        res.status(400).json({ error: tooLarge ? 'Image must be 8 MB or smaller.' : 'Could not read the uploaded photo.' });
        return;
      }

      const itemId = itemIdFrom(req.params['id']);
      if (itemId === null) {
        res.status(400).json({ error: 'Item ID is required.' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Choose a JPEG, PNG, or WebP photo.' });
        return;
      }

      try {
        const gallery = await appendUploadedImage(requestBusinessId(req), itemId, file.buffer);
        res.status(201).json(gallery);
      } catch (uploadError) {
        if (uploadError instanceof Error && uploadError.message === 'Item does not exist') {
          res.status(404).json({ error: uploadError.message });
          return;
        }
        if (uploadError instanceof ItemImageLimitError) {
          res.status(400).json({ error: uploadError.message });
          return;
        }
        res.status(400).json({
          error: uploadError instanceof Error ? uploadError.message : 'Could not save the photo.'
        });
      }
    })();
  });
});

itemRouter.put('/:id/images/order', async (req: Request, res: Response) => {
  const itemId = itemIdFrom(req.params['id']);
  if (itemId === null) {
    res.status(400).json({ error: 'Item ID is required.' });
    return;
  }
  const parsed = z.object({ ids: z.array(z.number().int()) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Image order must include each photo once.', issues: parsed.error.issues });
    return;
  }
  try {
    const gallery = await reorderItemImages(requestBusinessId(req), itemId, parsed.data.ids);
    res.status(200).json(gallery);
  } catch (error) {
    if (error instanceof Error && error.message === 'Item does not exist') {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error instanceof ItemImageOrderError) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not reorder photos.' });
  }
});

itemRouter.delete('/:id/images/:imageId', async (req: Request, res: Response) => {
  const itemId = itemIdFrom(req.params['id']);
  const imageId = itemIdFrom(req.params['imageId']);
  if (itemId === null || imageId === null) {
    res.status(400).json({ error: 'Item ID and image ID are required.' });
    return;
  }
  try {
    const gallery = await deleteItemImage(requestBusinessId(req), itemId, imageId);
    res.status(200).json(gallery);
  } catch (error) {
    if (error instanceof ItemImageNotFoundError || (error instanceof Error && error.message === 'Item does not exist')) {
      res.status(404).json({ error: error instanceof Error ? error.message : 'Image does not exist' });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not delete the photo.' });
  }
});

itemRouter.put('/:id/images', async (req: Request, res: Response) => {
  const itemId = itemIdFrom(req.params['id']);
  if (itemId === null) {
    res.status(400).json({ error: 'Item ID is required.' });
    return;
  }
  const parsed = z.object({ urls: z.array(HttpsUrl) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Image URL must be an https URL.', issues: parsed.error.issues });
    return;
  }
  try {
    const businessId = requestBusinessId(req);
    const urls = await replaceItemImages(businessId, itemId, parsed.data.urls);
    const gallery = await listItemImages(db, businessId, itemId);
    res.status(200).json({ ...gallery, urls });
  } catch (error) {
    if (error instanceof Error && error.message === 'Item does not exist') {
      res.status(404).json({ error: error.message });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not save images.' });
  }
});

itemRouter.patch('/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (typeof id !== 'string' || id.trim() === '') {
      return res.status(400).json({ error: 'Item ID is required.' });
    }

    const itemId = parseInt(id);
    if (Number.isNaN(itemId)) {
      return res.status(400).json({ error: 'Item ID is not a valid number.' });
    }

    const parsed = UpdateItemRequestSchema.safeParse({
      ...(typeof req.body === 'object' && req.body !== null ? req.body : {}),
      ...req.query
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
      return;
    }

    const item = await updateItem(requestBusinessId(req), itemId, parsed.data);
    res.status(200).json(item);
  } catch (error) {
    if (itemRuleError(error)) {
      res.status(400).json({ error: error.message });
      return;
    }

    if (error instanceof Error && error.message === 'Item does not exist') {
      res.status(404).json({ error: error.message });
      return;
    }

    if (SqlQueryError.is(error) && error.sqlState === '23514') {
      res.status(400).json({ error: 'Item violates a database constraint.' });
      return;
    }

    console.error(error);
    res.status(500).json({ error: 'Failed to update item.' });
  }
});

itemRouter.post('/', async (req: Request, res: Response) => {
  try {
    const data = CreateItemRequest.parse(req.body);
    const item = await createItem(requestBusinessId(req), data);
    res.status(200).json(item);
  } catch (error) {
    if (error instanceof Error && error.message === 'Item does not exist') {
      res.status(404).json({ error: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create item.' });
  }
});
