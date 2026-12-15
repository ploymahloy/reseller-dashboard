#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/207a6a106d2c3530cebbedaf42473906f6220d648b6bd4562616f0625ca76859/contract';
import endContract from '../../snapshots/207a6a106d2c3530cebbedaf42473906f6220d648b6bd4562616f0625ca76859/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f9b4f1433035a852476823e094c5def172f32f7443f04b789411a550da443e37/contract';
import startContract from '../../snapshots/f9b4f1433035a852476823e094c5def172f32f7443f04b789411a550da443e37/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'item',
        constraint: 'item_acquisition_id_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'item_image',
        constraint: 'item_image_item_id_fkey',
        kind: 'foreignKey',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'item',
        index: 'item_acquisition_id_idx_7bf4b5dc',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'item_image',
        index: 'item_image_item_id_idx_4b8ce5fb',
      }),
      this.addColumn({
        schema: 'public',
        table: 'item',
        column: col('business_id', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
      }),
      rawSql({
        id: 'data.backfill-item-business_id',
        label: 'Backfill item.business_id from the acquisition',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'backfill item.business_id',
            sql: `UPDATE "public"."item" AS item
                  SET "business_id" = acquisition.business_id
                  FROM "public"."acquisition" AS acquisition
                  WHERE item.acquisition_id = acquisition.id
                    AND item.business_id IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'item.business_id is filled',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."item" WHERE "business_id" IS NULL)`,
            expectation: { expects: 'present', object: 'item.business_id backfill' },
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'item', column: 'business_id' }),
      this.addColumn({
        schema: 'public',
        table: 'item_image',
        column: col('business_id', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
      }),
      rawSql({
        id: 'data.backfill-item-image-business_id',
        label: 'Backfill item_image.business_id from the item',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'backfill item_image.business_id',
            sql: `UPDATE "public"."item_image" AS image
                  SET "business_id" = item.business_id
                  FROM "public"."item" AS item
                  WHERE image.item_id = item.id
                    AND image.business_id IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'item_image.business_id is filled',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."item_image" WHERE "business_id" IS NULL)`,
            expectation: { expects: 'present', object: 'item_image.business_id backfill' },
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'item_image', column: 'business_id' }),
      this.addUnique({
        schema: 'public',
        table: 'acquisition',
        constraint: 'acquisition_id_business_id_key',
        columns: ['id', 'business_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'item',
        constraint: 'item_id_business_id_key',
        columns: ['id', 'business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'item',
        index: 'item_acquisition_id_business_id_idx_20f8f3b1',
        columns: ['acquisition_id', 'business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'item',
        index: 'item_business_id_idx',
        columns: ['business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'item_image',
        index: 'item_image_business_id_idx',
        columns: ['business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'item_image',
        index: 'item_image_item_id_business_id_idx_456b8b6d',
        columns: ['item_id', 'business_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'item',
        foreignKey: {
          name: 'item_acquisition_id_business_id_fkey',
          columns: ['acquisition_id', 'business_id'],
          references: { schema: 'public', table: 'acquisition', columns: ['id', 'business_id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'item',
        foreignKey: {
          name: 'item_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'item_image',
        foreignKey: {
          name: 'item_image_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'item_image',
        foreignKey: {
          name: 'item_image_item_id_business_id_fkey',
          columns: ['item_id', 'business_id'],
          references: { schema: 'public', table: 'item', columns: ['id', 'business_id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
