import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { db } from '@/prisma/db.js';

import { runSeed } from './seed-inventory.js';

const isDirectRun = () => {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
};

if (isDirectRun()) {
  const result = await runSeed();
  if (result.code === 0) console.log(result.message);
  else console.error(result.message);
  await db.close();
  process.exit(result.code);
}
