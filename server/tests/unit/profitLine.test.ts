import { describe, expect, it } from 'vitest';

import { classifyProfitLine, itemProfit } from '@/report/profit.js';

describe('profit lines', () => {
  it('classifies a realized sale', () => {
    const line = classifyProfitLine({ status: 'sold', sold_price: 25, allocated_cost: 9.68 });
    expect(line.kind).toBe('realized');
    expect(itemProfit(line)).toBe(15.32);
  });

  it('classifies an incomplete sale and excludes it from profit', () => {
    const line = classifyProfitLine({ status: 'completed', sold_price: null, allocated_cost: 10 });
    expect(line.kind).toBe('incomplete_sale');
    expect(itemProfit(line)).toBeNull();
  });

  it('classifies scrap as a loss of allocated cost', () => {
    const line = classifyProfitLine({ status: 'scrapped', sold_price: null, allocated_cost: 12.5 });
    expect(line.kind).toBe('scrapped');
    expect(itemProfit(line)).toBe(-12.5);
  });

  it('classifies returned and listed items as excluded', () => {
    expect(classifyProfitLine({ status: 'returned', sold_price: 25, allocated_cost: 10 }).kind).toBe('excluded');
    expect(classifyProfitLine({ status: 'listed', sold_price: null, allocated_cost: 10 }).kind).toBe('excluded');
  });
});
