import { afterEach, describe, expect, it } from 'vitest';

import { clientOrigin, DEFAULT_CLIENT_ORIGIN } from '@/shared/client-origin.js';

describe('clientOrigin', () => {
  afterEach(() => {
    delete process.env['CLIENT_ORIGIN'];
  });

  it('defaults to the local Vite origin', () => {
    delete process.env['CLIENT_ORIGIN'];
    expect(clientOrigin()).toBe(DEFAULT_CLIENT_ORIGIN);
    expect(DEFAULT_CLIENT_ORIGIN).toBe('http://localhost:5173');
  });

  it('reads CLIENT_ORIGIN from the environment', () => {
    process.env['CLIENT_ORIGIN'] = 'https://app.example.com';
    expect(clientOrigin()).toBe('https://app.example.com');
  });
});
