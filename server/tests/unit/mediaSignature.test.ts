import { describe, expect, it } from 'vitest';

import { signMediaUrl, verifyMediaSignature } from '@/item/media-signature.js';

describe('media signatures', () => {
  it('accepts a signature until the expiry and rejects tampering', () => {
    process.env['MEDIA_SIGNING_SECRET'] = 'test-secret';
    process.env['PUBLIC_API_URL'] = 'https://api.example';
    const now = Date.UTC(2026, 11, 15, 18, 0, 0);
    const url = new URL(signMediaUrl(4, 'abc.jpg', now));
    expect(url.origin + url.pathname).toBe('https://api.example/media/abc.jpg');
    expect(verifyMediaSignature({
      businessId: 4,
      storageKey: 'abc.jpg',
      exp: url.searchParams.get('exp') ?? '',
      sig: url.searchParams.get('sig') ?? '',
      nowMs: now + 60_000
    })).toBe(true);
    expect(verifyMediaSignature({
      businessId: 4,
      storageKey: 'abc.jpg',
      exp: url.searchParams.get('exp') ?? '',
      sig: url.searchParams.get('sig') ?? '',
      nowMs: now + 16 * 60_000
    })).toBe(false);
    expect(verifyMediaSignature({
      businessId: 5,
      storageKey: 'abc.jpg',
      exp: url.searchParams.get('exp') ?? '',
      sig: url.searchParams.get('sig') ?? '',
      nowMs: now
    })).toBe(false);
  });
});
