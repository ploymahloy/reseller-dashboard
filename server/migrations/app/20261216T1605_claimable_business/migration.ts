#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract';
import endContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import startContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

const claimableFunctionSql = `CREATE OR REPLACE FUNCTION app_claimable_business() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN (SELECT count(*)::int FROM app_user) = 0
     AND (SELECT count(*)::int FROM business) = 1
    THEN (SELECT id FROM business LIMIT 1)
    ELSE NULL
  END
$$;`;

const claimableFunctionReady = `SELECT EXISTS (
  SELECT 1 FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'app_claimable_business'
) AS "result"`;

const claimableGrantSql = `REVOKE ALL ON FUNCTION app_claimable_business() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_claimable_business() TO app_tenant;`;

const claimableGrantReady = `SELECT has_function_privilege('app_tenant', 'app_claimable_business()', 'EXECUTE') AS "result"`;

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'security.app-claimable-business',
        label: 'Create app_claimable_business for cold adopt',
        operationClass: 'data',
        invariantId: 'security.app-claimable-business-grant',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create app_claimable_business security definer',
            sql: claimableFunctionSql,
          },
        ],
        postcheck: [
          {
            description: 'app_claimable_business exists',
            sql: claimableFunctionReady,
            expectation: { expects: 'present', object: 'app_claimable_business()' },
          },
        ],
      }),
      rawSql({
        id: 'security.app-claimable-business-grant',
        label: 'Grant app_tenant execute on app_claimable_business',
        operationClass: 'widening',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'grant execute on app_claimable_business to app_tenant',
            sql: claimableGrantSql,
          },
        ],
        postcheck: [
          {
            description: 'app_tenant can execute app_claimable_business',
            sql: claimableGrantReady,
            expectation: { expects: 'present', object: 'app_claimable_business grant' },
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
