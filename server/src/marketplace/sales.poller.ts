import { db } from '@/prisma/db.js';
import { queryRows, withBusiness } from '@/auth/tenant.js';

import { getConnection, updateConnectionSettings, type ApiConnectionPlatform, type StoredConnection } from './connection.service.js';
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
  settings: StoredConnection['settings'],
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
  const targets = await db.transaction(async (tx) =>
    queryRows(tx, tx.raw.sql`SELECT business_id, platform FROM app_connection_targets()`, {
      business_id: 'pg/int8number@1',
      platform: 'pg/text@1'
    })
  );
  for (const target of targets) {
    if (target.platform !== 'ebay' && target.platform !== 'etsy' && target.platform !== 'whatnot') continue;
    const platform: ApiConnectionPlatform = target.platform;
    try {
      await withBusiness(target.business_id, async () => {
        const connection = await getConnection(target.business_id, platform);
        if (!connection) return;
        const since = connection.settings.last_polled_at
          ? new Date(connection.settings.last_polled_at)
          : new Date(0);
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
      });
    } catch (error) {
      console.error(error);
    }
  }

  const pendingBusinesses = await db.transaction(async (tx) =>
    queryRows(tx, tx.raw.sql`SELECT business_id FROM app_end_pending_businesses()`, {
      business_id: 'pg/int8number@1'
    })
  );
  for (const row of pendingBusinesses) {
    await withBusiness(row.business_id, async () => {
      const pending = await db.orm.public.Listing.where({ status: 'end_pending', business_id: row.business_id }).all();
      for (const listing of pending) {
        await endApiSiblings(row.business_id, listing.item_id, http, origins);
      }
    });
  }
};

export const startSalesPoller = () => {
  const timer = setInterval(() => {
    void pollSales().catch((error) => console.error(error));
  }, 2 * 60 * 1000);
  timer.unref();
};
