#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract';
import startContract from '../../snapshots/ad73af3c6bcfed7b44ff5986b66d5668cea20093e2bf4779ee48978358653711/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cea91a197c8cfa4547999b895f6370dce6b886f0709644b161976978cfa00622/contract';
import endContract from '../../snapshots/cea91a197c8cfa4547999b895f6370dce6b886f0709644b161976978cfa00622/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'item',
        column: col('sold_at', 'timestamptz(6)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'item',
        column: col('sold_price', 'numeric(12,2)', {
          codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 12, scale: 2 } },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'item',
        constraint: 'item_sold_price_nonnegative_79205855',
        expression: sql`sold_price IS NULL OR sold_price >= 0`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'item',
        index: 'item_business_id_sold_at_idx',
        columns: ['business_id', 'sold_at'],
      }),
      rawSql({
        id: 'data.backfill_item_sold_price',
        label: 'Backfill sold price and sold at for existing sales',
        operationClass: 'data',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'copy listing or list price onto sold items',
            sql: `UPDATE item
                  SET sold_price = COALESCE(
                        (
                          SELECT listing.price
                          FROM listing
                          WHERE listing.item_id = item.id
                            AND listing.business_id = item.business_id
                            AND listing.status = 'sold'
                          ORDER BY listing.id
                          LIMIT 1
                        ),
                        item.list_price
                      ),
                      sold_at = COALESCE(item.sold_at, item.updated_at)
                  WHERE item.status IN ('sold', 'shipped', 'completed')
                    AND item.sold_price IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'sold items with a known price are backfilled',
            sql: `SELECT NOT EXISTS (
                    SELECT 1 FROM item
                    WHERE status IN ('sold', 'shipped', 'completed')
                      AND sold_price IS NULL
                      AND (
                        list_price IS NOT NULL
                        OR EXISTS (
                          SELECT 1 FROM listing
                          WHERE listing.item_id = item.id
                            AND listing.status = 'sold'
                        )
                      )
                  )`,
            expectation: { expects: 'present', object: 'item sold price backfill' },
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
