import { describe, expect, it } from 'vitest';

import { itemProfit, isRealizedStatus, isRemainingStatus } from '@/report/profit.js';

describe('profit math', () => {
  it('computes realized profit as sold price minus allocated cost', () => {
    expect(itemProfit({ status: 'sold', sold_price: 25, allocated_cost: 9.68 })).toBe(15.32);
    expect(itemProfit({ status: 'shipped', sold_price: 8, allocated_cost: 10.23 })).toBe(-2.23);
    expect(itemProfit({ status: 'completed', sold_price: 10, allocated_cost: 10 })).toBe(0);
  });

  it('treats scrap as a loss of allocated cost', () => {
    expect(itemProfit({ status: 'scrapped', sold_price: null, allocated_cost: 12.5 })).toBe(-12.5);
  });

  it('excludes returned, unsold, and incomplete sales from profit', () => {
    expect(itemProfit({ status: 'returned', sold_price: 25, allocated_cost: 10 })).toBeNull();
    expect(itemProfit({ status: 'listed', sold_price: null, allocated_cost: 10 })).toBeNull();
    expect(itemProfit({ status: 'sold', sold_price: null, allocated_cost: 10 })).toBeNull();
  });

  it('classifies realized and remaining inventory statuses', () => {
    expect(isRealizedStatus('sold')).toBe(true);
    expect(isRealizedStatus('returned')).toBe(false);
    expect(isRemainingStatus('returned')).toBe(true);
    expect(isRemainingStatus('listed')).toBe(true);
    expect(isRemainingStatus('scrapped')).toBe(false);
    expect(isRemainingStatus('sold')).toBe(false);
  });
});
