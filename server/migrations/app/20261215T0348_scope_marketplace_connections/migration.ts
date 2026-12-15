#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract';
import endContract from '../../snapshots/2b900630759c137894ae108c0947dc47d91c9e9926a3e6453f56b76179505342/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a519bc055381de314368309b344199c82a6f3c0709a15cb4b0b37b11a30b9043/contract';
import startContract from '../../snapshots/a519bc055381de314368309b344199c82a6f3c0709a15cb4b0b37b11a30b9043/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'marketplace_connection',
        constraint: 'marketplace_connection_pkey',
        kind: 'primaryKey',
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketplace_connection',
        column: col('business_id', 'int8', { codecRef: { codecId: 'pg/int8number@1' } }),
      }),
      rawSql({
        id: 'data.backfill-marketplace-connection-business_id',
        label: 'Backfill marketplace_connection.business_id from the first business',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'backfill marketplace_connection.business_id',
            sql: `UPDATE "public"."marketplace_connection"
                  SET "business_id" = (SELECT id FROM "public"."business" ORDER BY id ASC LIMIT 1)
                  WHERE "business_id" IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'marketplace_connection.business_id is filled',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."marketplace_connection" WHERE "business_id" IS NULL)`,
            expectation: { expects: 'present', object: 'marketplace_connection.business_id backfill' },
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'marketplace_connection', column: 'business_id' }),
      this.addPrimaryKey({
        schema: 'public',
        table: 'marketplace_connection',
        constraint: 'marketplace_connection_pkey',
        columns: ['business_id', 'platform'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketplace_connection',
        index: 'marketplace_connection_business_id_idx',
        columns: ['business_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketplace_connection',
        foreignKey: {
          name: 'marketplace_connection_business_id_fkey',
          columns: ['business_id'],
          references: { schema: 'public', table: 'business', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
