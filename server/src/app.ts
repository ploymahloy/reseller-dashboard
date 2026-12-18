import cors from 'cors';
import express, { type Express } from 'express';
import { acquisitionRouter } from './acquisition/acquisition.router.js';
import { itemRouter } from './item/item.router.js';
import { mediaRouter } from './item/media.router.js';
import { itemListingRouter, listingRouter } from './listing/listing.router.js';
import { marketplaceRouter } from './marketplace/marketplace.router.js';
import { reportRouter } from './report/report.router.js';
import { supplierRouter } from './supplier/supplier.router.js';
import { userRouter } from './auth/auth.router.js';
import { sessionRouter } from './auth/session.router.js';
import { requireSession } from './auth/require-session.js';
import { clientOrigin } from './shared/client-origin.js';

export const createApp = (options?: { beforeRoutes?: (app: Express) => void }) => {
  const app = express();
  app.use(
    cors({
      origin: (origin, callback) => {
        const allowed = clientOrigin();
        if (!origin || origin === allowed) {
          callback(null, allowed);
        } else {
          callback(null, false);
        }
      },
      credentials: true
    })
  );
  app.use(express.json());
  options?.beforeRoutes?.(app);
  app.use((req, res, next) => {
    void requireSession(req, res, next);
  });
  app.use('/media', mediaRouter);
  app.use('/users', userRouter);
  app.use('/session', sessionRouter);
  app.use('/acquisitions', acquisitionRouter);
  app.use('/items/:itemId/listings', itemListingRouter);
  app.use('/items', itemRouter);
  app.use('/listings', listingRouter);
  app.use('/suppliers', supplierRouter);
  app.use('/marketplace', marketplaceRouter);
  app.use('/reports', reportRouter);
  return app;
};
