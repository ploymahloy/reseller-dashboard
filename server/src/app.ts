import cors from 'cors';
import express, { type Express } from 'express';
import { acquisitionRouter } from './acquisition/acquisition.router.js';
import { itemRouter } from './item/item.router.js';
import { mediaRouter } from './item/media.router.js';
import { itemListingRouter, listingRouter } from './listing/listing.router.js';
import { marketplaceRouter } from './marketplace/marketplace.router.js';
import { supplierRouter } from './supplier/supplier.router.js';

export const createApp = (options?: { beforeRoutes?: (app: Express) => void }) => {
  const app = express();
  // TODO: Add proper CORS configuration
  app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
  app.use(express.json());
  options?.beforeRoutes?.(app);
  app.use('/media', mediaRouter);
  app.use('/acquisitions', acquisitionRouter);
  app.use('/items/:itemId/listings', itemListingRouter);
  app.use('/items', itemRouter);
  app.use('/listings', listingRouter);
  app.use('/suppliers', supplierRouter);
  app.use('/marketplace', marketplaceRouter);
  return app;
};
