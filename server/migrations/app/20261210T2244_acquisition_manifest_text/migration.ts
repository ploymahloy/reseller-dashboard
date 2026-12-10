#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/29b15d96fa22f3a4fa6bc824b07d26eb225bfbb1bd184f2d80809384024dbee8/contract';
import startContract from '../../snapshots/29b15d96fa22f3a4fa6bc824b07d26eb225bfbb1bd184f2d80809384024dbee8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/35486c8e222453a2270edd3d74e5566a6f095980c5bb0d8e089571ad782ef092/contract';
import endContract from '../../snapshots/35486c8e222453a2270edd3d74e5566a6f095980c5bb0d8e089571ad782ef092/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.alterColumnType({
        schema: 'public',
        table: 'acquisition',
        column: 'manifest',
        type: 'text',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
