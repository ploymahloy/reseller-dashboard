#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/35486c8e222453a2270edd3d74e5566a6f095980c5bb0d8e089571ad782ef092/contract';
import startContract from '../../snapshots/35486c8e222453a2270edd3d74e5566a6f095980c5bb0d8e089571ad782ef092/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5cd5d39d53c1f839832f42a231e7737f0dc72605393ad5386dde9690e3f32913/contract';
import endContract from '../../snapshots/5cd5d39d53c1f839832f42a231e7737f0dc72605393ad5386dde9690e3f32913/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      rawSql({
        id: 'function.set_updated_at',
        label: 'Create function set_updated_at()',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create function set_updated_at',
            sql: `CREATE OR REPLACE FUNCTION set_updated_at()
                  RETURNS TRIGGER AS $$
                  BEGIN
                    NEW.updated_at = NOW();
                    RETURN NEW;
                  END;
                  $$ LANGUAGE plpgsql`,
          },
        ],
        postcheck: [
          {
            description: 'function set_updated_at exists',
            sql: `SELECT EXISTS (
                    SELECT 1 FROM pg_proc p
                    JOIN pg_namespace n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'public' AND p.proname = 'set_updated_at'
                  )`,
            expectation: { expects: 'present', object: 'function set_updated_at()' },
          },
        ],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'listing_platform',
        members: ['ebay', 'etsy', 'whatnot', 'poshmark', 'mercari', 'depop', 'facebook', 'other'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'listing_status',
        members: ['draft', 'active', 'end_pending', 'ended', 'sold'],
      }),
      this.createTable({
        schema: 'public',
        table: 'item_image',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('item_id', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('position', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('url', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('item_image_position_nonnegative_c03c2ccb', sql`position >= 0`),
          checkExpression('item_image_url_https_7240d628', sql`url ~ '^https://[^[:space:]]+$'`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'listing',
        columns: [
          col('category_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('details', 'text', {
            notNull: true,
            default: lit('{}'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('external_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('item_id', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('platform', '"listing_platform"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'listing_platform' } },
          }),
          col('price', 'numeric(12,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 12, scale: 2 } },
          }),
          col('status', '"listing_status"', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'listing_status' } },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('url', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'listing_category_id_not_blank_b84c0285',
            sql`category_id IS NULL OR TRIM(category_id) <> ''`,
          ),
          checkExpression('listing_price_nonnegative_faabb23d', sql`price >= 0`),
          checkExpression(
            'listing_url_http_f03665d3',
            sql`url = '' OR url ~ '^https?://[^[:space:]]+$'`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketplace_connection',
        columns: [
          col('access_token', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('expires_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('external_account_id', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('platform', '"listing_platform"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'listing_platform' } },
          }),
          col('refresh_token', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('settings', 'text', {
            notNull: true,
            default: lit('{}'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['platform']),
          checkExpression(
            'marketplace_connection_token_not_blank_82760e46',
            sql`TRIM(access_token) <> ''`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'listing',
        constraint: 'listing_item_id_platform_key',
        columns: ['item_id', 'platform'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'item_image',
        index: 'item_image_item_id_idx_4b8ce5fb',
        columns: ['item_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'item_image',
        index: 'item_image_item_id_position_idx',
        columns: ['item_id', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'listing',
        index: 'listing_item_id_idx_4b8ce5fb',
        columns: ['item_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'item_image',
        foreignKey: {
          name: 'item_image_item_id_fkey',
          columns: ['item_id'],
          references: { schema: 'public', table: 'item', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'listing',
        foreignKey: {
          name: 'listing_item_id_fkey',
          columns: ['item_id'],
          references: { schema: 'public', table: 'item', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      rawSql({
        id: 'listing.backfill_from_item_url',
        label: 'Backfill listing rows from item.listing_url',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'insert one listing per item that already has a URL',
            sql: `INSERT INTO listing (item_id, platform, status, price, url)
                  SELECT
                    item.id,
                    CASE
                      WHEN host ~ '(^|\\.)ebay\\.' THEN 'ebay'
                      WHEN host ~ '(^|\\.)etsy\\.com$' THEN 'etsy'
                      WHEN host ~ '(^|\\.)whatnot\\.com$' THEN 'whatnot'
                      WHEN host ~ '(^|\\.)poshmark\\.' THEN 'poshmark'
                      WHEN host ~ '(^|\\.)mercari\\.com$' THEN 'mercari'
                      WHEN host ~ '(^|\\.)depop\\.com$' THEN 'depop'
                      WHEN host ~ '(^|\\.)facebook\\.com$' OR host ~ '(^|\\.)fb\\.com$' THEN 'facebook'
                      ELSE 'other'
                    END::listing_platform,
                    CASE WHEN item.status = 'listed' THEN 'active' ELSE 'draft' END::listing_status,
                    COALESCE(item.list_price, 0),
                    item.listing_url
                  FROM (
                    SELECT
                      id,
                      listing_url,
                      status,
                      list_price,
                      lower(substring(listing_url from 'https?://([^/:]+)')) AS host
                    FROM item
                    WHERE listing_url <> ''
                  ) AS item
                  WHERE NOT EXISTS (
                    SELECT 1 FROM listing WHERE listing.item_id = item.id
                  )`,
          },
          {
            description: 'clear listing_url when the item does not have exactly one active listing',
            sql: `UPDATE item
                  SET listing_url = ''
                  WHERE listing_url <> ''
                    AND (
                      SELECT count(*) FROM listing
                      WHERE listing.item_id = item.id AND listing.status = 'active'
                    ) <> 1`,
          },
        ],
        postcheck: [
          {
            description: 'every item URL has a listing row',
            sql: `SELECT NOT EXISTS (
                    SELECT 1 FROM item
                    WHERE listing_url <> ''
                      AND NOT EXISTS (SELECT 1 FROM listing WHERE listing.item_id = item.id)
                  )`,
            expectation: { expects: 'present', object: 'listing backfill' },
          },
        ],
      }),
      rawSql({
        id: 'trigger.listing_set_updated_at',
        label: 'Create trigger listing_set_updated_at',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create trigger listing_set_updated_at',
            sql: `CREATE TRIGGER listing_set_updated_at
                  BEFORE UPDATE ON listing
                  FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
          },
        ],
        postcheck: [
          {
            description: 'trigger listing_set_updated_at exists',
            sql: `SELECT EXISTS (
                    SELECT 1 FROM pg_trigger t
                    JOIN pg_class c ON c.oid = t.tgrelid
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'public'
                      AND c.relname = 'listing'
                      AND t.tgname = 'listing_set_updated_at'
                      AND NOT t.tgisinternal
                  )`,
            expectation: { expects: 'present', object: 'trigger listing_set_updated_at on listing' },
          },
        ],
      }),
      rawSql({
        id: 'trigger.marketplace_connection_set_updated_at',
        label: 'Create trigger marketplace_connection_set_updated_at',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create trigger marketplace_connection_set_updated_at',
            sql: `CREATE TRIGGER marketplace_connection_set_updated_at
                  BEFORE UPDATE ON marketplace_connection
                  FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
          },
        ],
        postcheck: [
          {
            description: 'trigger marketplace_connection_set_updated_at exists',
            sql: `SELECT EXISTS (
                    SELECT 1 FROM pg_trigger t
                    JOIN pg_class c ON c.oid = t.tgrelid
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'public'
                      AND c.relname = 'marketplace_connection'
                      AND t.tgname = 'marketplace_connection_set_updated_at'
                      AND NOT t.tgisinternal
                  )`,
            expectation: { expects: 'present', object: 'trigger marketplace_connection_set_updated_at' },
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
