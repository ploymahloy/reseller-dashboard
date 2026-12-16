#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract';
import startContract from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract';
import endContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql, sql } from '@prisma/orm-postgres/migration';

const tenantFunctionsSql = `DO $$
BEGIN
  CREATE ROLE app_tenant NOINHERIT LOGIN NOSUPERUSER NOBYPASSRLS;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION current_business_id() RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.business_id', true), '')::bigint
$$;

CREATE OR REPLACE FUNCTION app_open_user(p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  found bigint;
BEGIN
  SELECT business_id INTO found FROM app_user WHERE email = p_email;
  PERFORM set_config('app.business_id', COALESCE(found::text, ''), true);
END $$;

CREATE OR REPLACE FUNCTION app_insert_business(p_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  new_id bigint;
BEGIN
  INSERT INTO business (name) VALUES (p_name) RETURNING id INTO new_id;
  PERFORM set_config('app.business_id', new_id::text, true);
END $$;

CREATE OR REPLACE FUNCTION app_open_session(p_token_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  found bigint;
BEGIN
  SELECT app_user.business_id INTO found
  FROM session
  JOIN app_user ON app_user.id = session.user_id
  WHERE session.token_hash = p_token_hash
    AND session.expires_at > now();
  PERFORM set_config('app.business_id', COALESCE(found::text, ''), true);
END $$;

CREATE OR REPLACE FUNCTION app_connection_targets()
RETURNS TABLE (business_id bigint, platform text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT marketplace_connection.business_id, marketplace_connection.platform::text
  FROM marketplace_connection
$$;

CREATE OR REPLACE FUNCTION app_end_pending_businesses()
RETURNS TABLE (business_id bigint)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT listing.business_id
  FROM listing
  WHERE listing.status = 'end_pending'
$$;`;

const tenantFunctionsReady = `SELECT (
  EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'current_business_id'
  )
  AND EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'app_open_user'
  )
  AND EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'app_insert_business'
  )
  AND EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'app_open_session'
  )
  AND EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'app_connection_targets'
  )
  AND EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'app_end_pending_businesses'
  )
) AS "result"`;

const tenantGrantsSql = `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_tenant;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_tenant;

REVOKE ALL ON FUNCTION app_open_user(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_insert_business(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_open_session(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_connection_targets() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_end_pending_businesses() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_open_user(text) TO app_tenant;
GRANT EXECUTE ON FUNCTION app_insert_business(text) TO app_tenant;
GRANT EXECUTE ON FUNCTION app_open_session(text) TO app_tenant;
GRANT EXECUTE ON FUNCTION app_connection_targets() TO app_tenant;
GRANT EXECUTE ON FUNCTION app_end_pending_businesses() TO app_tenant;
GRANT EXECUTE ON FUNCTION current_business_id() TO app_tenant;`;

const tenantGrantsReady = `SELECT (
  has_table_privilege('app_tenant', 'public.supplier', 'SELECT,INSERT,UPDATE,DELETE')
  AND has_function_privilege('app_tenant', 'current_business_id()', 'EXECUTE')
  AND has_function_privilege('app_tenant', 'app_open_user(text)', 'EXECUTE')
  AND has_function_privilege('app_tenant', 'app_insert_business(text)', 'EXECUTE')
  AND has_function_privilege('app_tenant', 'app_open_session(text)', 'EXECUTE')
  AND has_function_privilege('app_tenant', 'app_connection_targets()', 'EXECUTE')
  AND has_function_privilege('app_tenant', 'app_end_pending_businesses()', 'EXECUTE')
  AND EXISTS (
    SELECT 1
    FROM pg_default_acl a
    JOIN pg_namespace n ON n.oid = a.defaclnamespace
    JOIN pg_roles r ON r.oid = a.defaclrole
    WHERE n.nspname = 'public'
      AND r.rolname = current_user
      AND a.defaclobjtype = 'r'
      AND EXISTS (
        SELECT 1 FROM aclexplode(a.defaclacl) x
        JOIN pg_roles grantee ON grantee.oid = x.grantee
        WHERE grantee.rolname = 'app_tenant'
      )
  )
) AS "result"`;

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
        id: 'security.tenant-definer-functions',
        label: 'Create tenant definer functions for the app role',
        operationClass: 'data',
        invariantId: 'security.tenant-definer-grants',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create app_tenant role if missing and tenant definer functions',
            sql: tenantFunctionsSql,
          },
        ],
        postcheck: [
          {
            description: 'tenant definer functions exist',
            sql: tenantFunctionsReady,
            expectation: { expects: 'present', object: 'tenant definer functions' },
          },
        ],
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'acquisition' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'app_user' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'business' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'item' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'item_image' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'listing' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'marketplace_connection' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'session' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'supplier' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'acquisition',
        policy: {
          naming: { kind: 'wire', prefix: 'acquisition_tenant', hash: 'a1ea8898' },
          tableName: 'acquisition',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'app_user',
        policy: {
          naming: { kind: 'wire', prefix: 'app_user_tenant', hash: 'a1ea8898' },
          tableName: 'app_user',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'business',
        policy: {
          naming: { kind: 'wire', prefix: 'business_tenant', hash: '080ce75e' },
          tableName: 'business',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'item',
        policy: {
          naming: { kind: 'wire', prefix: 'item_tenant', hash: 'a1ea8898' },
          tableName: 'item',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'item_image',
        policy: {
          naming: { kind: 'wire', prefix: 'item_image_tenant', hash: 'a1ea8898' },
          tableName: 'item_image',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'listing',
        policy: {
          naming: { kind: 'wire', prefix: 'listing_tenant', hash: 'a1ea8898' },
          tableName: 'listing',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'marketplace_connection',
        policy: {
          naming: { kind: 'wire', prefix: 'marketplace_connection_tenant', hash: 'a1ea8898' },
          tableName: 'marketplace_connection',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'session',
        policy: {
          naming: { kind: 'wire', prefix: 'session_tenant', hash: '5e4e18dc' },
          tableName: 'session',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`user_id IN (SELECT id FROM app_user WHERE business_id = NULLIF(current_setting('app.business_id', true), '')::bigint)`,
          withCheck: sql`user_id IN (SELECT id FROM app_user WHERE business_id = NULLIF(current_setting('app.business_id', true), '')::bigint)`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'supplier',
        policy: {
          naming: { kind: 'wire', prefix: 'supplier_tenant', hash: 'a1ea8898' },
          tableName: 'supplier',
          namespaceId: 'public',
          operation: 'all',
          roles: ['app_tenant'],
          using: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          withCheck: sql`business_id = NULLIF(current_setting('app.business_id', true), '')::bigint`,
          permissive: true,
        },
      }),
      rawSql({
        id: 'security.tenant-grants',
        label: 'Grant the app role access to tenant tables and functions',
        operationClass: 'widening',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'grant table, sequence, and function privileges to app_tenant',
            sql: tenantGrantsSql,
          },
        ],
        postcheck: [
          {
            description: 'app_tenant holds table and function privileges',
            sql: tenantGrantsReady,
            expectation: { expects: 'present', object: 'app_tenant grants' },
          },
        ],
      }),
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
