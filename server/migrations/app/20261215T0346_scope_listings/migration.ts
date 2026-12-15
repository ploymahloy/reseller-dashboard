#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/207a6a106d2c3530cebbedaf42473906f6220d648b6bd4562616f0625ca76859/contract';
import startContract from '../../snapshots/207a6a106d2c3530cebbedaf42473906f6220d648b6bd4562616f0625ca76859/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a519bc055381de314368309b344199c82a6f3c0709a15cb4b0b37b11a30b9043/contract';
import endContract from '../../snapshots/a519bc055381de314368309b344199c82a6f3c0709a15cb4b0b37b11a30b9043/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'listing',
        constraint: 'listing_item_id_fkey',
        kind: 'foreignKey',
      }),
      this.dropIndex({ schema: 'public', table: 'listing', index: 'listing_item_id_idx_4b8ce5fb' }),
      this.addColumn({
        schema: 'public',
        table: 'listing',
        column: col('business_id', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
      }),
      rawSql({
        id: 'data.backfill-listing-business_id',
        label: 'Backfill listing.business_id from the item',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'backfill listing.business_id',
            sql: `UPDATE "public"."listing" AS listing
                  SET "business_id" = item.business_id
                  FROM "public"."item" AS item
                  WHERE listing.item_id = item.id
                    AND listing.business_id IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'listing.business_id is filled',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."listing" WHERE "business_id" IS NULL)`,
            expectation: { expects: 'present', object: 'listing.business_id backfill' },
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'listing', column: 'business_id' }),
      this.addUnique({
        schema: 'public',
        table: 'listing',
        constraint: 'listing_id_business_id_key',
        columns: ['id', 'business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'listing',
        index: 'listing_business_id_idx',
        columns: ['business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'listing',
        index: 'listing_item_id_business_id_idx_456b8b6d',
        columns: ['item_id', 'business_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'listing',
        foreignKey: {
          name: 'listing_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'listing',
        foreignKey: {
          name: 'listing_item_id_business_id_fkey',
          columns: ['item_id', 'business_id'],
          references: { schema: 'public', table: 'item', columns: ['id', 'business_id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
