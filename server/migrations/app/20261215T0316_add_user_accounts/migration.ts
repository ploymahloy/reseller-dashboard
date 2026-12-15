#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1fbb0b8201b8f0b21079300f8467398a183312166fc9590c7ab78b1f729b0150/contract';
import startContract from '../../snapshots/1fbb0b8201b8f0b21079300f8467398a183312166fc9590c7ab78b1f729b0150/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/686192b7fc1d53e3d1520365172eb3e440d365d1b0e859fd7842dba96481bf46/contract';
import endContract from '../../snapshots/686192b7fc1d53e3d1520365172eb3e440d365d1b0e859fd7842dba96481bf46/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'app_user',
        columns: [
          col('business_id', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('password_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'app_user_email_normalized_a2e6b446',
            sql`email = LOWER(TRIM(email)) AND email <> ''`,
          ),
          checkExpression(
            'app_user_password_hash_not_blank_a1dfa60d',
            sql`TRIM(password_hash) <> ''`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'business',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('business_name_not_blank_b3fec168', sql`TRIM(name) <> ''`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'session',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('expires_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('user_id', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('session_token_hash_not_blank_350b6d3c', sql`TRIM(token_hash) <> ''`),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'app_user',
        constraint: 'app_user_email_key',
        columns: ['email'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'session',
        constraint: 'session_token_hash_key',
        columns: ['token_hash'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'app_user',
        index: 'app_user_business_id_idx',
        columns: ['business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'session',
        index: 'session_user_id_idx',
        columns: ['user_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'app_user',
        foreignKey: {
          name: 'app_user_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'session',
        foreignKey: {
          name: 'session_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'public', table: 'app_user', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      rawSql({
        id: 'trigger.business_set_updated_at',
        label: 'Create trigger business_set_updated_at',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create trigger business_set_updated_at',
            sql: `CREATE TRIGGER business_set_updated_at
                  BEFORE UPDATE ON business
                  FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
          },
        ],
        postcheck: [
          {
            description: 'trigger business_set_updated_at exists',
            sql: `SELECT EXISTS (
              SELECT 1 FROM pg_trigger t
              JOIN pg_class c ON c.oid = t.tgrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public'
                AND c.relname = 'business'
                AND t.tgname = 'business_set_updated_at'
                AND NOT t.tgisinternal
            )`,
            expectation: { expects: 'present', object: 'trigger business_set_updated_at on business' },
          },
        ],
      }),
      rawSql({
        id: 'trigger.app_user_set_updated_at',
        label: 'Create trigger app_user_set_updated_at',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create trigger app_user_set_updated_at',
            sql: `CREATE TRIGGER app_user_set_updated_at
                  BEFORE UPDATE ON app_user
                  FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
          },
        ],
        postcheck: [
          {
            description: 'trigger app_user_set_updated_at exists',
            sql: `SELECT EXISTS (
              SELECT 1 FROM pg_trigger t
              JOIN pg_class c ON c.oid = t.tgrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public'
                AND c.relname = 'app_user'
                AND t.tgname = 'app_user_set_updated_at'
                AND NOT t.tgisinternal
            )`,
            expectation: { expects: 'present', object: 'trigger app_user_set_updated_at on app_user' },
          },
        ],
      }),
      rawSql({
        id: 'trigger.session_set_updated_at',
        label: 'Create trigger session_set_updated_at',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create trigger session_set_updated_at',
            sql: `CREATE TRIGGER session_set_updated_at
                  BEFORE UPDATE ON session
                  FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
          },
        ],
        postcheck: [
          {
            description: 'trigger session_set_updated_at exists',
            sql: `SELECT EXISTS (
              SELECT 1 FROM pg_trigger t
              JOIN pg_class c ON c.oid = t.tgrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public'
                AND c.relname = 'session'
                AND t.tgname = 'session_set_updated_at'
                AND NOT t.tgisinternal
            )`,
            expectation: { expects: 'present', object: 'trigger session_set_updated_at on session' },
          },
        ],
      }),
      rawSql({
        id: 'data.existing_inventory_business',
        label: 'Create the Existing inventory business when none exists',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'insert Existing inventory business',
            sql: `INSERT INTO "public"."business" ("name")
                  SELECT 'Existing inventory'
                  WHERE NOT EXISTS (SELECT 1 FROM "public"."business")`,
          },
        ],
        postcheck: [
          {
            description: 'at least one business exists',
            sql: `SELECT EXISTS (SELECT 1 FROM "public"."business")`,
            expectation: { expects: 'present', object: 'business row' },
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
