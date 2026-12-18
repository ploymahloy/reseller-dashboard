import { z } from 'zod';

import { isListingUrl, ListingUrl } from './url.js';

export const ListingPlatform = z.enum([
  'ebay',
  'etsy',
  'whatnot',
  'poshmark',
  'mercari',
  'depop',
  'facebook',
  'other'
]);

export type ListingPlatform = z.infer<typeof ListingPlatform>;

export const ListingPlatformLabel: Record<ListingPlatform, string> = {
  ebay: 'eBay',
  etsy: 'Etsy',
  whatnot: 'Whatnot',
  poshmark: 'Poshmark',
  mercari: 'Mercari',
  depop: 'Depop',
  facebook: 'Facebook',
  other: 'Other'
};

export const API_PLATFORMS = ['ebay', 'etsy', 'whatnot'] as const satisfies readonly ListingPlatform[];

export const isApiPlatform = (platform: ListingPlatform): platform is (typeof API_PLATFORMS)[number] =>
  API_PLATFORMS.some((entry) => entry === platform);

export const ListingStatus = z.enum(['draft', 'active', 'end_pending', 'ended', 'sold']);

export type ListingStatus = z.infer<typeof ListingStatus>;

export const ListingAspectSchema = z.object({
  name: z.string().trim().min(1),
  value: z.string().trim().min(1)
});

export type ListingAspect = z.infer<typeof ListingAspectSchema>;

export const ListingDimensionsSchema = z.object({
  weight: z.number().positive(),
  weight_unit: z.enum(['ounce', 'pound']),
  length: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  dimension_unit: z.enum(['inch', 'centimeter'])
});

export type ListingDimensions = z.infer<typeof ListingDimensionsSchema>;

export const ListingDetailsSchema = z.object({
  aspects: z.array(ListingAspectSchema).default([]),
  dimensions: ListingDimensionsSchema.optional(),
  offer_id: z.string().optional()
});

export type ListingDetails = z.infer<typeof ListingDetailsSchema>;

export const ListingSchema = z.object({
  id: z.number(),
  item_id: z.number(),
  platform: ListingPlatform,
  status: ListingStatus,
  price: z.number().nonnegative(),
  url: ListingUrl,
  external_id: z.string().nullable(),
  category_id: z.string().nullable(),
  details: ListingDetailsSchema,
  last_error: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Listing = z.infer<typeof ListingSchema>;

export const CreateListingRequestSchema = z.object({
  item_id: z.coerce.number(),
  platform: ListingPlatform,
  price: z.coerce.number().nonnegative({ error: 'List price cannot be negative.' }),
  url: ListingUrl.default(''),
  status: ListingStatus.optional(),
  category_id: z.string().trim().min(1).nullable().optional(),
  details: ListingDetailsSchema.optional()
}).superRefine((value, ctx) => {
  if (value.status === 'active' && !isListingUrl(value.url)) {
    ctx.addIssue({
      code: 'custom',
      message: 'An active listing requires an http or https URL.',
      path: ['url']
    });
  }
});

export type CreateListingRequest = z.infer<typeof CreateListingRequestSchema>;

export const UpdateListingRequestSchema = z.object({
  platform: ListingPlatform.optional(),
  price: z.coerce.number().nonnegative({ error: 'List price cannot be negative.' }).optional(),
  url: ListingUrl.optional(),
  status: ListingStatus.optional(),
  category_id: z.string().trim().min(1).nullable().optional(),
  details: ListingDetailsSchema.optional(),
  external_id: z.string().trim().min(1).nullable().optional(),
  last_error: z.string().nullable().optional()
}).superRefine((value, ctx) => {
  if (value.status === 'active' && value.url !== undefined && !isListingUrl(value.url)) {
    ctx.addIssue({
      code: 'custom',
      message: 'An active listing requires an http or https URL.',
      path: ['url']
    });
  }
});

export type UpdateListingRequest = z.infer<typeof UpdateListingRequestSchema>;

export const MarkListingSoldRequestSchema = z.object({
  sold_price: z.coerce.number().nonnegative({ error: 'Sold price cannot be negative.' })
});

export type MarkListingSoldRequest = z.infer<typeof MarkListingSoldRequestSchema>;

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
};

export const platformFromUrl = (url: string): ListingPlatform => {
  const host = hostOf(url);
  if (/(^|\.)ebay\./.test(host)) return 'ebay';
  if (/(^|\.)etsy\.com$/.test(host)) return 'etsy';
  if (/(^|\.)whatnot\.com$/.test(host)) return 'whatnot';
  if (/(^|\.)poshmark\./.test(host)) return 'poshmark';
  if (/(^|\.)mercari\.com$/.test(host)) return 'mercari';
  if (/(^|\.)depop\.com$/.test(host)) return 'depop';
  if (/(^|\.)facebook\.com$/.test(host) || /(^|\.)fb\.com$/.test(host)) return 'facebook';
  return 'other';
};

export const mirroredListingUrl = (listings: ReadonlyArray<Pick<Listing, 'status' | 'url'>>): string => {
  const active = listings.filter((listing) => listing.status === 'active');
  return active.length === 1 ? active[0]?.url ?? '' : '';
};
