import { describe, expect, it } from 'vitest';

import { type Item } from 'shared/item.schema';
import { classifyItem } from 'shared/item.lifecycle';

const item = (overrides: Partial<Item> = {}): Item => ({
  id: 1,
  acquisition_id: 1,
  name: 'Widget',
  sku: 'sku-1',
  condition: 'used_good',
  allocated_cost: 10,
  list_price: null,
  sold_price: null,
  sold_at: null,
  listing_url: '',
  listings: [],
  thumbnail_url: null,
  status: 'purchased',
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides
});

describe('item lifecycle', () => {
  it('classifies unsold pipeline items as inventory', () => {
    expect(classifyItem(item({ status: 'ready_to_list', list_price: 20 })).kind).toBe('inventory');
    expect(classifyItem(item({ status: 'returned', sold_price: 25, sold_at: new Date() })).kind).toBe('inventory');
  });

  it('classifies listed items separately from remaining inventory', () => {
    const classified = classifyItem(item({ status: 'listed', list_price: 20, listing_url: 'https://shop.example/a' }));
    expect(classified.kind).toBe('listed');
    expect(classified.item.status).toBe('listed');
  });

  it('classifies realized sales that have a sold price', () => {
    const classified = classifyItem(item({ status: 'sold', sold_price: 25, sold_at: new Date() }));
    expect(classified.kind).toBe('realized');
    if (classified.kind !== 'realized') return;
    expect(classified.item.sold_price).toBe(25);
  });

  it('classifies realized statuses without a sold price as incomplete sales', () => {
    const classified = classifyItem(item({ status: 'shipped', sold_price: null }));
    expect(classified.kind).toBe('incomplete_sale');
    if (classified.kind !== 'incomplete_sale') return;
    expect(classified.item.sold_price).toBeNull();
  });

  it('classifies scrapped items', () => {
    expect(classifyItem(item({ status: 'scrapped' })).kind).toBe('scrapped');
  });
});
