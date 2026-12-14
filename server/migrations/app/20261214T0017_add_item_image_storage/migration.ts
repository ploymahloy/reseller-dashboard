#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/1fbb0b8201b8f0b21079300f8467398a183312166fc9590c7ab78b1f729b0150/contract';
import endContract from '../../snapshots/1fbb0b8201b8f0b21079300f8467398a183312166fc9590c7ab78b1f729b0150/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/5cd5d39d53c1f839832f42a231e7737f0dc72605393ad5386dde9690e3f32913/contract';
import startContract from '../../snapshots/5cd5d39d53c1f839832f42a231e7737f0dc72605393ad5386dde9690e3f32913/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'item_image',
        constraint: 'item_image_url_https_7240d628',
      }),
      this.addColumn({
        schema: 'public',
        table: 'item_image',
        column: col('storage_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'item_image',
        constraint: 'item_image_storage_key_safe_26086910',
        expression: sql`storage_key IS NULL OR storage_key ~ '^[A-Za-z0-9_-]+\\.(jpg|png|webp)$'`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'item_image',
        constraint: 'item_image_url_http_d411d544',
        expression: sql`url ~ '^https?://[^[:space:]]+$'`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'item_image',
        constraint: 'item_image_storage_key_key',
        columns: ['storage_key'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
