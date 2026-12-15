import { db } from '@/prisma/db.js';
import { listItemImageUrls } from '@/item/image.service.js';

import { isApiPlatform, type Listing, type ListingPlatform } from '../listing/listing.schema.js';
import {
  ListingNotFoundError,
  confirmListingEnded,
  endListing,
  markListingSold,
  toListing,
  updateListing
} from '../listing/listing.service.js';
import { getConnection, type ApiConnectionPlatform } from './connection.service.js';
import { createEbayAdapter } from './ebay.js';
import { createEtsyAdapter } from './etsy.js';
import { fetchHttp, type MarketplaceHttp } from './http.js';
import { createWhatnotAdapter } from './whatnot.js';

export class PublishBlockedError extends Error {
  constructor() {
    super('End the manual listing before publishing.');
    this.name = 'PublishBlockedError';
  }
}

export type MarketplaceOrigins = {
  ebay?: string;
  etsy?: string;
  whatnot?: string;
};

const failureMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Marketplace request failed.';

const loadListing = async (businessId: number, id: number): Promise<Listing> => {
  const row = await db.orm.public.Listing.where({ id, business_id: businessId }).first();
  if (!row) throw new ListingNotFoundError();
  return toListing(row);
};

const contextFor = async (businessId: number, listing: Listing) => {
  const item = await db.orm.public.Item.where({ id: listing.item_id, business_id: businessId }).first();
  if (!item) throw new Error('Item does not exist');
  return {
    sku: `item-${item.id}`,
    title: item.name,
    description: `${item.name}. Condition: ${item.condition}.`,
    condition: item.condition,
    price: listing.price,
    categoryId: listing.category_id,
    aspects: listing.details.aspects,
    images: await listItemImageUrls(db, businessId, item.id),
    externalId: listing.external_id,
    offerId: listing.details.offer_id ?? null,
    dimensions: listing.details.dimensions
  };
};

const adapterFor = async (
  businessId: number,
  platform: ApiConnectionPlatform,
  http: MarketplaceHttp,
  origins: MarketplaceOrigins
) => {
  const connection = await getConnection(businessId, platform);
  if (!connection) throw new Error(`${platform} is not connected.`);
  if (platform === 'ebay') {
    const sandbox = process.env['EBAY_ENV'] !== 'production';
    const base = origins.ebay ?? (sandbox ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com');
    return createEbayAdapter(http, base, connection.access_token, connection.settings);
  }
  if (platform === 'etsy') {
    return createEtsyAdapter(http, connection.access_token, connection.settings, origins.etsy);
  }
  return createWhatnotAdapter(http, connection.access_token, connection.settings, origins.whatnot);
};

const rememberFailure = async (businessId: number, id: number, error: unknown, status: 'draft' | 'end_pending') => {
  await updateListing(businessId, id, { status, last_error: failureMessage(error) });
};

export const publishListing = async (
  businessId: number,
  id: number,
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<Listing> => {
  const listing = await loadListing(businessId, id);
  if (!isApiPlatform(listing.platform)) throw new Error('This platform is tracked by hand.');
  if (listing.url !== '' && listing.external_id === null && listing.status === 'active') {
    throw new PublishBlockedError();
  }

  try {
    const adapter = await adapterFor(businessId, listing.platform, http, origins);
    const published = await adapter.publish(await contextFor(businessId, listing));
    return await updateListing(businessId, id, {
      status: 'active',
      url: published.url,
      external_id: published.external_id,
      last_error: null,
      details: {
        ...listing.details,
        ...(published.offer_id ? { offer_id: published.offer_id } : {})
      }
    });
  } catch (error) {
    if (error instanceof PublishBlockedError) throw error;
    await rememberFailure(businessId, id, error, 'draft');
    throw error;
  }
};

export const reviseListing = async (
  businessId: number,
  id: number,
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<void> => {
  const listing = await loadListing(businessId, id);
  if (!isApiPlatform(listing.platform) || !listing.external_id || listing.status !== 'active') return;
  try {
    const adapter = await adapterFor(businessId, listing.platform, http, origins);
    await adapter.revise(await contextFor(businessId, listing));
    await updateListing(businessId, id, { last_error: null });
  } catch (error) {
    await updateListing(businessId, id, { last_error: failureMessage(error) });
    throw error;
  }
};

export const endOnMarketplace = async (
  businessId: number,
  id: number,
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<Listing> => {
  const listing = await loadListing(businessId, id);
  if (!isApiPlatform(listing.platform) || !listing.external_id) return endListing(businessId, id);
  try {
    const adapter = await adapterFor(businessId, listing.platform, http, origins);
    await adapter.end(await contextFor(businessId, listing));
    return await endListing(businessId, id);
  } catch (error) {
    await rememberFailure(businessId, id, error, 'end_pending');
    throw error;
  }
};

export const endApiSiblings = async (
  businessId: number,
  itemId: number,
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<void> => {
  const rows = await db.orm.public.Listing.where({ item_id: itemId, business_id: businessId }).all();
  for (const row of rows) {
    const listing = toListing(row);
    if (listing.status !== 'end_pending' || !isApiPlatform(listing.platform) || !listing.external_id) continue;
    try {
      const adapter = await adapterFor(businessId, listing.platform, http, origins);
      await adapter.end(await contextFor(businessId, listing));
      await confirmListingEnded(businessId, listing.id);
    } catch (error) {
      await updateListing(businessId, listing.id, { last_error: failureMessage(error) });
    }
  }
};

export const completeSale = async (
  businessId: number,
  id: number,
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<Listing> => {
  const sold = await markListingSold(businessId, id);
  await endApiSiblings(businessId, sold.item_id, http, origins);
  return loadListing(businessId, id);
};

export const retryListing = async (
  businessId: number,
  id: number,
  http: MarketplaceHttp = fetchHttp,
  origins: MarketplaceOrigins = {}
): Promise<Listing> => {
  const listing = await loadListing(businessId, id);
  if (listing.status === 'end_pending') return endOnMarketplace(businessId, id, http, origins);
  return publishListing(businessId, id, http, origins);
};

export const findListingByExternalId = async (
  businessId: number,
  platform: ListingPlatform,
  externalId: string
) => {
  const row = await db.orm.public.Listing.where({ business_id: businessId, platform, external_id: externalId }).first();
  return row ? toListing(row) : null;
};
