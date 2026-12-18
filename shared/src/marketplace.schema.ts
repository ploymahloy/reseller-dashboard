import { z } from 'zod';

import { ListingDimensionsSchema } from './listing.schema.js';

export const EbaySettingsSchema = z.object({
  fulfillment_policy_id: z.string().trim().min(1),
  payment_policy_id: z.string().trim().min(1),
  return_policy_id: z.string().trim().min(1),
  merchant_location_key: z.string().trim().min(1)
});

export type EbaySettings = z.infer<typeof EbaySettingsSchema>;

export const EtsySettingsSchema = z.object({
  shop_id: z.string().trim().min(1),
  shipping_profile_id: z.string().trim().min(1).optional()
});

export type EtsySettings = z.infer<typeof EtsySettingsSchema>;

export const WhatnotSettingsSchema = ListingDimensionsSchema;

export type WhatnotSettings = z.infer<typeof WhatnotSettingsSchema>;

export const ConnectionSettingsSchema = z.object({
  ebay: EbaySettingsSchema.optional(),
  etsy: EtsySettingsSchema.optional(),
  whatnot: WhatnotSettingsSchema.optional(),
  last_polled_at: z.string().optional()
});

export type ConnectionSettings = z.infer<typeof ConnectionSettingsSchema>;

export const parseConnectionSettings = (value: string): ConnectionSettings => {
  try {
    const parsed = ConnectionSettingsSchema.safeParse(JSON.parse(value));
    if (parsed.success) return parsed.data;
  } catch {
    // Invalid stored settings are treated as empty so a bad row can be repaired.
  }
  return {};
};

export const MarketplacePlatform = z.enum(['ebay', 'etsy', 'whatnot']);
export type MarketplacePlatform = z.infer<typeof MarketplacePlatform>;

export const MarketplaceViewSchema = z.object({
  platform: MarketplacePlatform,
  connected: z.boolean(),
  external_account_id: z.string(),
  settings: ConnectionSettingsSchema
});

export type MarketplaceViewJson = z.infer<typeof MarketplaceViewSchema>;

export type MarketplaceView =
  | { platform: MarketplacePlatform; connected: false }
  | {
    platform: MarketplacePlatform;
    connected: true;
    external_account_id: string;
    settings: ConnectionSettings;
  };

export const classifyMarketplaceView = (view: MarketplaceViewJson): MarketplaceView =>
  view.connected
    ? {
      platform: view.platform,
      connected: true,
      external_account_id: view.external_account_id,
      settings: view.settings
    }
    : { platform: view.platform, connected: false };
