import { withBusiness } from '@/auth/tenant.js';
import { db } from '@/prisma/db.js';

import type { ListingPlatform } from 'shared/listing.schema';
import {
  type ConnectionSettings,
  type MarketplaceView,
  parseConnectionSettings
} from 'shared/marketplace.schema';

export const API_CONNECTION_PLATFORMS = ['ebay', 'etsy', 'whatnot'] as const;
export type ApiConnectionPlatform = (typeof API_CONNECTION_PLATFORMS)[number];

export class MarketplaceNotConnectedError extends Error {
  constructor(platform: string) {
    super(`${platform} is not connected.`);
    this.name = 'MarketplaceNotConnectedError';
  }
}

type ConnectionRow = {
  business_id: number;
  platform: ListingPlatform;
  access_token: string;
  refresh_token: string;
  expires_at: Date | null;
  external_account_id: string;
  settings: string;
};

export type StoredConnection = {
  business_id: number;
  platform: ApiConnectionPlatform;
  access_token: string;
  refresh_token: string;
  expires_at: Date | null;
  external_account_id: string;
  settings: ConnectionSettings;
};

const isApiPlatform = (platform: ListingPlatform): platform is ApiConnectionPlatform =>
  API_CONNECTION_PLATFORMS.some((entry) => entry === platform);

const toStored = (row: ConnectionRow): StoredConnection | null => {
  if (!isApiPlatform(row.platform)) return null;
  return {
    business_id: row.business_id,
    platform: row.platform,
    access_token: row.access_token,
    refresh_token: row.refresh_token,
    expires_at: row.expires_at,
    external_account_id: row.external_account_id,
    settings: parseConnectionSettings(row.settings)
  };
};

export const toMarketplaceView = (connection: StoredConnection | null, platform: ApiConnectionPlatform): MarketplaceView =>
  connection === null
    ? { platform, connected: false }
    : {
      platform,
      connected: true,
      external_account_id: connection.external_account_id,
      settings: connection.settings
    };

export const listConnections = async (businessId: number): Promise<StoredConnection[]> =>
  withBusiness(businessId, async () => {
    const rows = await db.orm.public.MarketplaceConnection.where({ business_id: businessId }).all();
    return rows.flatMap((row) => {
      const stored = toStored(row);
      return stored ? [stored] : [];
    });
  });

export const listAllConnections = async (): Promise<StoredConnection[]> => {
  const rows = await db.orm.public.MarketplaceConnection.all();
  return rows.flatMap((row) => {
    const stored = toStored(row);
    return stored ? [stored] : [];
  });
};

export const getConnection = async (
  businessId: number,
  platform: ApiConnectionPlatform
): Promise<StoredConnection | null> =>
  withBusiness(businessId, async () => {
    const row = await db.orm.public.MarketplaceConnection.where({ business_id: businessId, platform }).first();
    return row ? toStored(row) : null;
  });

export const saveConnection = async (input: {
  business_id: number;
  platform: ApiConnectionPlatform;
  access_token: string;
  refresh_token?: string;
  expires_at?: Date | null;
  external_account_id?: string;
  settings?: ConnectionSettings;
}): Promise<StoredConnection> => withBusiness(input.business_id, async () => {
  const settings = JSON.stringify(input.settings ?? {});
  const existing = await db.orm.public.MarketplaceConnection
    .where({ business_id: input.business_id, platform: input.platform })
    .first();
  const data = {
    access_token: input.access_token,
    refresh_token: input.refresh_token ?? '',
    expires_at: input.expires_at ?? null,
    external_account_id: input.external_account_id ?? '',
    settings
  };
  const row = existing
    ? await db.orm.public.MarketplaceConnection.where({
      business_id: input.business_id,
      platform: input.platform
    }).update(data)
    : await db.orm.public.MarketplaceConnection.create({
      business_id: input.business_id,
      platform: input.platform,
      ...data
    });
  if (!row) throw new Error('Failed to save marketplace connection');
  const stored = toStored(row);
  if (!stored) throw new Error('Failed to save marketplace connection');
  return stored;
});

export const updateConnectionSettings = async (
  businessId: number,
  platform: ApiConnectionPlatform,
  settings: ConnectionSettings
): Promise<StoredConnection> => withBusiness(businessId, async () => {
  const current = await getConnection(businessId, platform);
  if (!current) throw new MarketplaceNotConnectedError(platform);
  const merged = { ...current.settings, ...settings };
  const row = await db.orm.public.MarketplaceConnection
    .where({ business_id: businessId, platform })
    .update({ settings: JSON.stringify(merged) });
  if (!row) throw new MarketplaceNotConnectedError(platform);
  const stored = toStored(row);
  if (!stored) throw new MarketplaceNotConnectedError(platform);
  return stored;
});

export const disconnectMarketplace = async (
  businessId: number,
  platform: ApiConnectionPlatform
): Promise<void> => withBusiness(businessId, async () => {
  await db.orm.public.MarketplaceConnection.where({ business_id: businessId, platform }).deleteAll();
});
