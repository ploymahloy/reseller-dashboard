import { describe, expect, it } from 'vitest';

import { type Listing } from 'shared/listing.schema';
import { classifyListing } from 'shared/listing.lifecycle';

const listing = (overrides: Partial<Listing> = {}): Listing => ({
  id: 1,
  item_id: 15,
  platform: 'ebay',
  status: 'draft',
  price: 25,
  url: '',
  external_id: null,
  category_id: null,
  details: { aspects: [] },
  last_error: null,
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides
});

describe('listing lifecycle', () => {
  it('classifies drafts', () => {
    expect(classifyListing(listing({ status: 'draft' })).kind).toBe('draft');
  });

  it('classifies active listings', () => {
    const classified = classifyListing(listing({ status: 'active', url: 'https://shop.example/a' }));
    expect(classified.kind).toBe('active');
    if (classified.kind !== 'active') return;
    expect(classified.listing.url).toBe('https://shop.example/a');
  });

  it('classifies ended, pending, and sold listings as inactive', () => {
    expect(classifyListing(listing({ status: 'ended' })).kind).toBe('inactive');
    expect(classifyListing(listing({ status: 'end_pending' })).kind).toBe('inactive');
    expect(classifyListing(listing({ status: 'sold' })).kind).toBe('inactive');
  });
});
