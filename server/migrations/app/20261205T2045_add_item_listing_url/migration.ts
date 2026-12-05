#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/29b15d96fa22f3a4fa6bc824b07d26eb225bfbb1bd184f2d80809384024dbee8/contract';
import endContract from '../../snapshots/29b15d96fa22f3a4fa6bc824b07d26eb225bfbb1bd184f2d80809384024dbee8/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8e8e7aca73e7dce6ee70e6f649c3f11ffb2b12990d53428e0d3e7198f41d19e5/contract';
import startContract from '../../snapshots/8e8e7aca73e7dce6ee70e6f649c3f11ffb2b12990d53428e0d3e7198f41d19e5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'item',
        column: col('listing_url', 'text', {
          notNull: true,
          default: lit(''),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'item',
        constraint: 'item_listing_url_http_1852e6bf',
        expression: sql`listing_url = '' OR listing_url ~ '^https?://[^[:space:]]+$'`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
