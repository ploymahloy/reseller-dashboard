#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/686192b7fc1d53e3d1520365172eb3e440d365d1b0e859fd7842dba96481bf46/contract';
import startContract from '../../snapshots/686192b7fc1d53e3d1520365172eb3e440d365d1b0e859fd7842dba96481bf46/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f9b4f1433035a852476823e094c5def172f32f7443f04b789411a550da443e37/contract';
import endContract from '../../snapshots/f9b4f1433035a852476823e094c5def172f32f7443f04b789411a550da443e37/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'acquisition',
        constraint: 'acquisition_supplier_name_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'supplier',
        constraint: 'supplier_pkey',
        kind: 'primaryKey',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'acquisition',
        index: 'acquisition_supplier_name_idx',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'supplier',
        index: 'supplier_name_lower_idx_5e83f06d',
      }),
      this.addColumn({
        schema: 'public',
        table: 'acquisition',
        column: col('business_id', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
      }),
      rawSql({
        id: 'data.backfill-acquisition-business_id',
        label: 'Backfill acquisition.business_id from the first business',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'backfill acquisition.business_id',
            sql: `UPDATE "public"."acquisition"
                  SET "business_id" = (SELECT id FROM "public"."business" ORDER BY id ASC LIMIT 1)
                  WHERE "business_id" IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'acquisition.business_id is filled',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."acquisition" WHERE "business_id" IS NULL)`,
            expectation: { expects: 'present', object: 'acquisition.business_id backfill' },
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'acquisition', column: 'business_id' }),
      this.addColumn({
        schema: 'public',
        table: 'supplier',
        column: col('business_id', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
      }),
      rawSql({
        id: 'data.backfill-supplier-business_id',
        label: 'Backfill supplier.business_id from the first business',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'backfill supplier.business_id',
            sql: `UPDATE "public"."supplier"
                  SET "business_id" = (SELECT id FROM "public"."business" ORDER BY id ASC LIMIT 1)
                  WHERE "business_id" IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'supplier.business_id is filled',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."supplier" WHERE "business_id" IS NULL)`,
            expectation: { expects: 'present', object: 'supplier.business_id backfill' },
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'supplier', column: 'business_id' }),
      this.addPrimaryKey({
        schema: 'public',
        table: 'supplier',
        constraint: 'supplier_pkey',
        columns: ['business_id', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'acquisition',
        index: 'acquisition_business_id_idx_23036de8',
        columns: ['business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'acquisition',
        index: 'acquisition_business_id_supplier_name_idx',
        columns: ['business_id', 'supplier_name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplier',
        index: 'supplier_business_id_idx_23036de8',
        columns: ['business_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'supplier',
        index: 'supplier_business_id_name_lower_idx_28dc1ed7',
        expression: sql`business_id, LOWER(name)`,
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'acquisition',
        foreignKey: {
          name: 'acquisition_business_id_supplier_name_fkey',
          columns: ['business_id', 'supplier_name'],
          references: { schema: 'public', table: 'supplier', columns: ['business_id', 'name'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'acquisition',
        foreignKey: {
          name: 'acquisition_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'supplier',
        foreignKey: {
          name: 'supplier_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
