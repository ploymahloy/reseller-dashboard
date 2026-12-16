import 'dotenv/config';
import { AsyncLocalStorage } from 'node:async_hooks';

import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { PostgresTransactionContext, PostgresTransactionOptions } from '@prisma/orm-postgres/runtime';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

const requiredEnv = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
};

const appDatabaseUrl = requiredEnv('APP_DATABASE_URL');
requiredEnv('MEDIA_SIGNING_SECRET');

export const contract = contractFromJson<Contract>(contractJson);

const root = postgres({
  contract,
  url: appDatabaseUrl
});

export type Tx = PostgresTransactionContext<Contract>;

const als = new AsyncLocalStorage<Tx>();
let testTransaction: Tx | null = null;

export const assignTestTransaction = (tx: Tx | null) => {
  testTransaction = tx;
};

const activeTransaction = () => als.getStore() ?? testTransaction;

export const runWithActiveTx = <T>(fn: () => T): T => {
  const current = als.getStore();
  const tx = current ?? testTransaction;
  if (!tx || current) return fn();
  return als.run(tx, fn);
};

type Orm = typeof root.orm;

export const db = {
  get orm(): Orm {
    return (activeTransaction()?.orm ?? root.orm) as Orm;
  },
  transaction<R>(fn: (tx: Tx) => PromiseLike<R>, options?: PostgresTransactionOptions): Promise<R> {
    const existing = activeTransaction();
    if (existing) return Promise.resolve(fn(existing));
    return root.transaction((tx) => als.run(tx, () => fn(tx)), options);
  },
  close: () => root.close()
};
