import 'dotenv/config';
import { afterAll, beforeAll } from 'vitest';

import { db } from './db.js';
import { ensureSuiteAuth, removeSuiteAuth } from './SuiteAuth.js';

process.env['MEDIA_SIGNING_SECRET'] = 'test-secret';
if (!process.env['APP_DATABASE_URL']) throw new Error('APP_DATABASE_URL is required.');

beforeAll(async () => {
  await ensureSuiteAuth();
});

afterAll(async () => {
  await removeSuiteAuth();
  await db.close();
});
