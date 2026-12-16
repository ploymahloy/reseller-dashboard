#!/usr/bin/env -S node
import type {
  Contract as End,
  Contract as Start,
} from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract';
import endContract from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract.json' with { type: 'json' };
import startContract from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

const tenantRlsSql = `DO $$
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
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_tenant;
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
GRANT EXECUTE ON FUNCTION current_business_id() TO app_tenant;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'supplier', 'acquisition', 'item', 'item_image', 'listing', 'marketplace_connection', 'app_user'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I TO app_tenant USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id())',
      table_name
    );
  END LOOP;
END $$;

ALTER TABLE business ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON business;
CREATE POLICY tenant_isolation ON business
  TO app_tenant
  USING (id = current_business_id())
  WITH CHECK (id = current_business_id());

ALTER TABLE session ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON session;
CREATE POLICY tenant_isolation ON session
  TO app_tenant
  USING (user_id IN (SELECT id FROM app_user WHERE business_id = current_business_id()))
  WITH CHECK (user_id IN (SELECT id FROM app_user WHERE business_id = current_business_id()));`;

const tenantRlsReady = `SELECT (
  EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'current_business_id'
  )
  AND EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'app_open_session'
  )
  AND EXISTS (
    SELECT 1 FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'session' AND pol.polname = 'tenant_isolation'
  )
  AND EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'supplier' AND c.relrowsecurity
  )
) AS "result"`;

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'security.tenant-rls',
        label: 'Add tenant row-level security for the app role',
        operationClass: 'data',
        invariantId: 'security.tenant-rls',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create tenant role, definer functions, grants, and policies',
            sql: tenantRlsSql,
          },
        ],
        postcheck: [
          {
            description: 'tenant functions and session policy exist',
            sql: tenantRlsReady,
            expectation: { expects: 'present', object: 'tenant row-level security' },
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
