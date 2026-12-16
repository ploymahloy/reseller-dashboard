import { afterAll, beforeAll } from 'vitest';

import { db, installJoinedTransactions } from './db.js';
import { ensureSuiteAuth, removeSuiteAuth } from './SuiteAuth.js';

process.env['MEDIA_SIGNING_SECRET'] = 'test-secret';

installJoinedTransactions();

beforeAll(async () => {
  await ensureSuiteAuth();
});

afterAll(async () => {
  await removeSuiteAuth();
  await db.close();
});
