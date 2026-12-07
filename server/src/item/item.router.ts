import { SqlQueryError } from '@prisma/orm-family-sql/errors';
import { Router, type Request, type Response } from 'express';
import {
  getItems,
  getItemQuantities,
  updateItem,
  updateItems,
  createItem,
  BatchItemUpdateError,
  ListedWithoutPriceError,
  ListedWithoutUrlError
} from './item.service.js';
import {
  ItemListQuerySchema,
  ItemQuantityQuerySchema,
  UpdateItemRequestSchema,
  BatchUpdateItemsRequestSchema,
  CreateItemRequest
} from './item.schema.js';

export const itemRouter = Router();

itemRouter.get('/', async (req: Request, res: Response) => {
  try {
    const filter = ItemListQuerySchema.parse(req.query);
    const page = await getItems(filter);
    res.status(200).json(page);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to return item list.' });
  }
});

itemRouter.get('/quantities', async (req: Request, res: Response) => {
  try {
    const query = ItemQuantityQuerySchema.parse(req.query);
    const quantities = await getItemQuantities(query.sortOnColumn, query.order);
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

    const items = await updateItems(parsed.data.items);
    res.status(200).json({ items });
  } catch (error) {
    if (error instanceof BatchItemUpdateError) {
      const cause = error.cause;
      if (cause instanceof ListedWithoutPriceError || cause instanceof ListedWithoutUrlError) {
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

    const item = await updateItem(itemId, parsed.data);
    res.status(200).json(item);
  } catch (error) {
    if (error instanceof ListedWithoutPriceError || error instanceof ListedWithoutUrlError) {
      res.status(400).json({ error: error.message });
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
    const item = await createItem(data);
    res.status(200).json(item);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create item.' });
  }
});
