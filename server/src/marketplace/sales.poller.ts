import { db } from '@/prisma/db.js';

import { isApiPlatform } from '../listing/listing.schema.js';
import { listAllConnections, updateConnectionSettings, type ApiConnectionPlatform } from './connection.service.js';
import { createEbayAdapter } from './ebay.js';
import { createEtsyAdapter } from './etsy.js';
import { fetchHttp, type MarketplaceHttp } from './http.js';
import {
  completeSale,
  endApiSiblings,
  findListingByExternalId,
  type MarketplaceOrigins
} from './publish.js';
import { createWhatnotAdapter } from './whatnot.js';

const adapterFor = (
  platform: ApiConnectionPlatform,
  token: string,
  settings: Awaited<ReturnType<typeof listAllConnections>>[number]['settings'],
  http: MarketplaceHttp,
  origins: MarketplaceOrigins
) => {
  if (platform === 'ebay') {
    const sandbox = process.env['EBAY_ENV'] !== 'production';
    const base = origins.ebay ?? (sandbox ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com');
    return createEbayAdapter(http, base, token, settings);
  }
  if (platform === 'etsy') return createEtsyAdapter(http, token, settings, origins.etsy);
  return createWhatnotAdapter(http, token, settings, origins.whatnot);
};

export const pollSales = async (
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<void> => {
  const connections = await listAllConnections();
  for (const connection of connections) {
    if (!isApiPlatform(connection.platform)) continue;
    const since = connection.settings.last_polled_at
      ? new Date(connection.settings.last_polled_at)
      : new Date(0);
    try {
      const adapter = adapterFor(connection.platform, connection.access_token, connection.settings, http, origins);
      const sales = await adapter.salesSince(since);
      for (const sale of sales) {
        const listing = await findListingByExternalId(connection.business_id, connection.platform, sale.external_id);
        if (!listing || listing.status === 'sold') continue;
        await completeSale(connection.business_id, listing.id, http, origins);
      }
      await updateConnectionSettings(connection.business_id, connection.platform, {
        ...connection.settings,
        last_polled_at: new Date().toISOString()
      });
    } catch (error) {
      console.error(error);
    }
  }

  const pendingItems = new Set<number>();
  const pending = await db.orm.public.Listing.where({ status: 'end_pending' }).all();
  for (const row of pending) pendingItems.add(row.item_id);
  for (const itemId of pendingItems) {
    const item = await db.orm.public.Item.where({ id: itemId }).first();
    if (item) await endApiSiblings(item.business_id, itemId, http, origins);
  }
};

export const startSalesPoller = () => {
  const timer = setInterval(() => {
    void pollSales().catch((error) => console.error(error));
  }, 2 * 60 * 1000);
  timer.unref();
};
