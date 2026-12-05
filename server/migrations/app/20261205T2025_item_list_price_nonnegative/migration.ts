#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8e8e7aca73e7dce6ee70e6f649c3f11ffb2b12990d53428e0d3e7198f41d19e5/contract';
import endContract from '../../snapshots/8e8e7aca73e7dce6ee70e6f649c3f11ffb2b12990d53428e0d3e7198f41d19e5/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/b6bfebca8a89dc11a0692001f39b182ef103850e2ddae51f5d2ca4f75aeb594f/contract';
import startContract from '../../snapshots/b6bfebca8a89dc11a0692001f39b182ef103850e2ddae51f5d2ca4f75aeb594f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addCheckConstraint({
        schema: 'public',
        table: 'item',
        constraint: 'item_list_price_nonnegative_78ef8ce3',
        expression: sql`list_price IS NULL OR list_price >= 0`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
