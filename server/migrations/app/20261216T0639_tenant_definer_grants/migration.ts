#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract';
import endContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import startContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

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
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
