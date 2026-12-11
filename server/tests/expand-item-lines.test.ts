import { describe, expect, it } from 'vitest';

import { expandItemLines } from '@/item/item.service.js';

describe('expandItemLines', () => {
  const lineBase = { name: 'Kirkland Peanuts', condition: 'new' as const, status: 'purchased' as const };
  const skuBulk = 'sku-bulk';

  it('keeps a quantity-1 line as one row', () => {
    const single = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 1, allocated_cost: 12.34 }], 7);
    expect(single).toHaveLength(1);
    expect(single[0]?.allocated_cost).toBe(12.34);
    expect(single[0]?.acquisition_id).toBe(7);
  });

  it('spreads leftover cents over the first rows', () => {
    const thirds = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 3, allocated_cost: 10 }], 7);
    expect(thirds.map((row) => row.allocated_cost).join()).toBe('3.34,3.33,3.33');
  });

  it('expands a quantity-15 line into rows that sum exactly', () => {
    const tubs = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 15, allocated_cost: 37.45 }], 7);
    const tubCents = tubs.reduce((total, row) => total + Math.round(row.allocated_cost * 100), 0);
    expect(tubs).toHaveLength(15);
    expect(tubCents).toBe(3745);
    expect(Math.max(...tubs.map((row) => row.allocated_cost)) - Math.min(...tubs.map((row) => row.allocated_cost))).toBeLessThan(
      0.011
    );
  });

  it('supports a zero-cost line', () => {
    const free = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 4, allocated_cost: 0 }], 7);
    expect(free).toHaveLength(4);
    expect(free.every((row) => row.allocated_cost === 0)).toBe(true);
  });
});
