import { describe, expect, it } from 'vitest';

import { platformFromUrl } from 'shared/listing.schema';

describe('platformFromUrl', () => {
  it('maps hosts to platforms', () => {
    expect(platformFromUrl('https://www.ebay.com/itm/1')).toBe('ebay');
    expect(platformFromUrl('https://shop.example/a')).toBe('other');
  });
});
