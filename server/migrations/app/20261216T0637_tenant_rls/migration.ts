#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract';
import startContract from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract';
import endContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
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
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
