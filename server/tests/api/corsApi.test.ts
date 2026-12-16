import { afterEach, describe, expect, it } from 'vitest';

import { createTestApp, withTestServer } from '../helpers/http.js';

describe('CORS', () => {
  const previousOrigin = process.env['CLIENT_ORIGIN'];

  afterEach(() => {
    if (previousOrigin === undefined) delete process.env['CLIENT_ORIGIN'];
    else process.env['CLIENT_ORIGIN'] = previousOrigin;
  });

  it('allows the configured CLIENT_ORIGIN and rejects others', async () => {
    process.env['CLIENT_ORIGIN'] = 'https://app.example.com';
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      const allowed = await fetch(`${baseUrl}/suppliers`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://app.example.com',
          'Access-Control-Request-Method': 'GET'
        }
      });
      expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.example.com');
      expect(allowed.headers.get('access-control-allow-credentials')).toBe('true');

      const denied = await fetch(`${baseUrl}/suppliers`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil.example',
          'Access-Control-Request-Method': 'GET'
        }
      });
      expect(denied.headers.get('access-control-allow-origin')).toBeNull();
    });
  });
});
