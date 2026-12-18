import { describe, expect, it } from 'vitest';

import { BatchUpdateItemEntrySchema, ItemListQuerySchema, UpdateItemRequestSchema } from 'shared/item.schema';
import { CreateListingRequestSchema, UpdateListingRequestSchema } from 'shared/listing.schema';

describe('item schemas', () => {
  it('accepts allocated_cost and created_at sort params', () => {
    const parsedSort = ItemListQuerySchema.safeParse({
      acquisition_id: '1',
      sort: 'allocated_cost',
      order: 'desc',
      page: '1',
      page_size: '1'
    });
    expect(parsedSort.success).toBe(true);
    if (!parsedSort.success) return;
    expect(parsedSort.data.sort).toBe('allocated_cost');
    expect(parsedSort.data.order).toBe('desc');
    expect(ItemListQuerySchema.safeParse({ sort: 'created_at', order: 'asc' }).success).toBe(true);
    expect(ItemListQuerySchema.safeParse({ sort: 'date_listed', order: 'asc' }).success).toBe(true);
    expect(ItemListQuerySchema.safeParse({ sort: 'date_listed', order: 'desc' }).success).toBe(true);
    expect(ItemListQuerySchema.safeParse({ order: 'sideways' }).success).toBe(false);
  });

  it('reads an allocated cost range', () => {
    const parsedCost = ItemListQuerySchema.safeParse({ allocated_cost: '0', allocated_cost_max: '12.50' });
    expect(parsedCost.success).toBe(true);
    if (!parsedCost.success) return;
    expect(parsedCost.data.allocated_cost).toBe(0);
    expect(parsedCost.data.allocated_cost_max).toBe(12.5);
    expect(ItemListQuerySchema.safeParse({ allocated_cost: '0,100' }).success).toBe(false);
  });

  it('reads update values without defaulting status', () => {
    const parsedUpdate = UpdateItemRequestSchema.parse({ condition: 'new', allocated_cost: '4.5' });
    expect(parsedUpdate.condition).toBe('new');
    expect(parsedUpdate.allocated_cost).toBe(4.5);
    expect(parsedUpdate.status).toBeUndefined();
    expect(UpdateItemRequestSchema.parse({}).status).toBeUndefined();
    expect(UpdateItemRequestSchema.parse({}).list_price).toBeUndefined();
  });

  it('reads a list price and rejects a negative one', () => {
    const parsedListPrice = UpdateItemRequestSchema.safeParse({ list_price: '9.50' });
    const explicitNullPrice = UpdateItemRequestSchema.safeParse({ list_price: null });
    expect(parsedListPrice.success).toBe(true);
    if (!parsedListPrice.success) return;
    expect(parsedListPrice.data.list_price).toBe(9.5);
    expect(parsedListPrice.data.status).toBeUndefined();
    expect(explicitNullPrice.success).toBe(true);
    if (!explicitNullPrice.success) return;
    expect(explicitNullPrice.data.list_price).toBeNull();
    expect(UpdateItemRequestSchema.safeParse({ list_price: '-1' }).success).toBe(false);
    expect(UpdateItemRequestSchema.safeParse({ list_price: -1 }).success).toBe(false);
  });

  it('reads a list price range', () => {
    const parsedListPriceRange = ItemListQuerySchema.safeParse({ list_price: '0', list_price_max: '20' });
    expect(parsedListPriceRange.success).toBe(true);
    if (!parsedListPriceRange.success) return;
    expect(parsedListPriceRange.data.list_price).toBe(0);
    expect(parsedListPriceRange.data.list_price_max).toBe(20);
    expect(ItemListQuerySchema.safeParse({ sort: 'list_price', order: 'asc' }).success).toBe(true);
  });

  it('reads a listing URL and rejects a null or invalid one', () => {
    const parsedListingUrl = UpdateItemRequestSchema.safeParse({ listing_url: ' https://shop.example/a ' });
    expect(parsedListingUrl.success).toBe(true);
    if (!parsedListingUrl.success) return;
    expect(parsedListingUrl.data.listing_url).toBe('https://shop.example/a');
    expect(UpdateItemRequestSchema.parse({}).listing_url).toBeUndefined();
    expect(UpdateItemRequestSchema.safeParse({ listing_url: null }).success).toBe(false);
    expect(UpdateItemRequestSchema.safeParse({ listing_url: 'not a url' }).success).toBe(false);
    expect(UpdateItemRequestSchema.safeParse({ listing_url: 'ftp://shop.example/a' }).success).toBe(false);
  });

  it('rejects a listed patch that clears the list price', () => {
    expect(UpdateItemRequestSchema.safeParse({ status: 'listed', list_price: null }).success).toBe(false);
    expect(BatchUpdateItemEntrySchema.safeParse({ id: 1, status: 'listed', list_price: null }).success).toBe(false);
  });

  it('rejects a sold patch that clears the sold price', () => {
    expect(UpdateItemRequestSchema.safeParse({ status: 'sold', sold_price: null }).success).toBe(false);
    expect(UpdateItemRequestSchema.safeParse({ status: 'shipped', sold_price: null }).success).toBe(false);
    expect(BatchUpdateItemEntrySchema.safeParse({ id: 1, status: 'completed', sold_price: null }).success).toBe(false);
  });

  it('accepts partial listed and sold patches that omit the required prices', () => {
    expect(UpdateItemRequestSchema.safeParse({ status: 'listed' }).success).toBe(true);
    expect(UpdateItemRequestSchema.safeParse({ status: 'sold' }).success).toBe(true);
    expect(UpdateItemRequestSchema.safeParse({ list_price: null }).success).toBe(true);
    expect(BatchUpdateItemEntrySchema.safeParse({ id: 1, status: 'listed', list_price: 12 }).success).toBe(true);
  });

  it('rejects an active listing write with an empty or invalid URL when both fields are present', () => {
    expect(CreateListingRequestSchema.safeParse({
      item_id: 1,
      platform: 'ebay',
      price: 10,
      status: 'active',
      url: ''
    }).success).toBe(false);
    expect(UpdateListingRequestSchema.safeParse({ status: 'active', url: '' }).success).toBe(false);
    expect(UpdateListingRequestSchema.safeParse({ status: 'active' }).success).toBe(true);
    expect(CreateListingRequestSchema.safeParse({
      item_id: 1,
      platform: 'ebay',
      price: 10,
      url: ''
    }).success).toBe(true);
  });
});
