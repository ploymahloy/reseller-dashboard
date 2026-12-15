import http from 'node:http';

export const startMarketplaceStub = async () => {
  let withdrawFails = true;
  let publishCount = 0;
  let lastInventory: { product?: { imageUrls?: string[] } } | null = null;
  const ok = (payload: unknown) => ({ status: 200, payload });
  const fail = (status: number) => ({ status, payload: {} });
  const stubResponse = (method: string, url: string, body: string, auth: string) => {
    if (url.includes('/identity/v1/oauth2/token')) {
      return body.includes('code=bad')
        ? fail(400)
        : ok({ access_token: 'ebay-access-2', refresh_token: 'ebay-refresh-2', expires_in: 100 });
    }
    if (url.includes('/oauth/token')) {
      return body.includes('code=bad')
        ? fail(400)
        : ok({ access_token: '44.etsy-access', refresh_token: 'etsy-refresh', expires_in: 100 });
    }
    if (url.endsWith('/me')) {
      return auth.includes('bad-token') ? fail(401) : ok({ id: 'wn-user' });
    }

    if (method === 'PUT' && url.includes('/sell/inventory/v1/inventory_item/')) {
      lastInventory = JSON.parse(body) satisfies { product?: { imageUrls?: string[] } };
      return ok({});
    }
    if (method === 'POST' && url.endsWith('/sell/inventory/v1/offer')) return ok({ offerId: 'off-1' });
    if (url.endsWith('/publish')) {
      publishCount += 1;
      return ok({ listingId: publishCount === 1 ? '111' : '222' });
    }
    if (url.endsWith('/withdraw')) {
      if (!withdrawFails) return ok({});
      withdrawFails = false;
      return fail(500);
    }
    if (url.includes('/sell/fulfillment/v1/order')) {
      return ok({ orders: [{ lineItems: [{ legacyItemId: '111' }] }] });
    }

    if (method === 'POST' && url.endsWith('/listings')) {
      return ok({ listing_id: 55, url: 'https://www.etsy.com/listing/55' });
    }
    if (url.endsWith('/receipts')) return ok({ results: [] });

    if (method === 'POST' && url.endsWith('/products')) {
      return ok({ id: 'wn-prod', url: 'https://www.whatnot.com/products/wn-prod' });
    }
    if (method === 'GET' && url.endsWith('/variants')) return ok({ variants: [{ id: 'var-1' }] });
    if (url.endsWith('/orders')) return ok({ orders: [] });

    return ok({});
  };

  return new Promise<{
    url: string;
    lastInventory: () => { product?: { imageUrls?: string[] } } | null;
    close: () => Promise<void>;
  }>((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const { status, payload } = stubResponse(
          req.method ?? 'GET',
          req.url ?? '/',
          Buffer.concat(chunks).toString(),
          String(req.headers['authorization'] ?? '')
        );
        res.statusCode = status;
        res.end(JSON.stringify(payload));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        lastInventory: () => lastInventory,
        close: () => new Promise((done) => server.close(() => done()))
      });
    });
  });
};


