import { afterAll, beforeAll } from 'vitest';

import { db, installJoinedTransactions } from './db.js';
import { ensureSuiteAuth, removeSuiteAuth } from './SuiteAuth.js';

installJoinedTransactions();

beforeAll(async () => {
  await ensureSuiteAuth();
});

afterAll(async () => {
  await removeSuiteAuth();
  await db.close();
});
