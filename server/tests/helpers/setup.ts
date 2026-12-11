import { afterAll } from 'vitest';

import { db, installJoinedTransactions } from './db.js';

installJoinedTransactions();

afterAll(async () => {
  await db.close();
});
