import type { ItemCondition } from '../item/item.schema.js';
import type { ListingAspect, ListingDimensions } from '../listing/listing.schema.js';
import type { ConnectionSettings } from './marketplace.schema.js';
import { fetchHttp, readJson, type MarketplaceHttp } from './http.js';

export type ListingContext = {
  sku: string;
  title: string;
  description: string;
  condition: ItemCondition;
  price: number;
  categoryId: string | null;
  aspects: ListingAspect[];
  images: string[];
  externalId: string | null;
  offerId: string | null;
  dimensions?: ListingDimensions;
};

export type PublishedListing = {
  external_id: string;
  url: string;
  offer_id?: string;
};

export type MarketplaceAdapter = {
  publish(listing: ListingContext): Promise<PublishedListing>;
  revise(listing: ListingContext): Promise<void>;
  end(listing: ListingContext): Promise<void>;
  salesSince(since: Date): Promise<Array<{ external_id: string }>>;
};

const EBAY_CONDITION: Record<ItemCondition, string> = {
  new: 'NEW',
  like_new: 'LIKE_NEW',
  refurbished: 'SELLER_REFURBISHED',
  used_good: 'USED_GOOD',
  used_fair: 'USED_ACCEPTABLE',
  salvage: 'FOR_PARTS_OR_NOT_WORKING'
};

const authHeaders = (token: string, json = true) => ({
  authorization: `Bearer ${token}`,
  ...(json ? { 'content-type': 'application/json' } : {})
});

export const createEbayAdapter = (
  http: MarketplaceHttp,
  baseUrl: string,
  token: string,
  settings: ConnectionSettings
): MarketplaceAdapter => {
  const requireReady = (listing: ListingContext) => {
    const ebay = settings.ebay;
    if (!ebay) throw new Error('Save eBay policies and a ship-from location before publishing.');
    if (listing.images.length === 0) throw new Error('Add an https image before publishing to eBay.');
    if (!listing.categoryId) throw new Error('Choose an eBay category before publishing.');
  };

  const inventoryBody = (listing: ListingContext) => ({
    availability: { shipToLocationAvailability: { quantity: 1 } },
    condition: EBAY_CONDITION[listing.condition],
    product: {
      title: listing.title,
      description: listing.description,
      imageUrls: listing.images,
      aspects: Object.fromEntries(listing.aspects.map((aspect) => [aspect.name, [aspect.value]]))
    }
  });

  return {
    async publish(listing) {
      requireReady(listing);
      const ebay = settings.ebay;
      if (!ebay) throw new Error('Save eBay policies and a ship-from location before publishing.');
      const itemResponse = await http({
        method: 'PUT',
        url: `${baseUrl}/sell/inventory/v1/inventory_item/${encodeURIComponent(listing.sku)}`,
        headers: authHeaders(token),
        body: JSON.stringify(inventoryBody(listing))
      });
      if (itemResponse.status >= 400) throw new Error('eBay rejected the inventory item.');

      const offerResponse = await http({
        method: 'POST',
        url: `${baseUrl}/sell/inventory/v1/offer`,
        headers: authHeaders(token),
        body: JSON.stringify({
          sku: listing.sku,
          marketplaceId: 'EBAY_US',
          format: 'FIXED_PRICE',
          categoryId: listing.categoryId,
          availableQuantity: 1,
          merchantLocationKey: ebay.merchant_location_key,
          pricingSummary: { price: { value: listing.price.toFixed(2), currency: 'USD' } },
          listingPolicies: {
            fulfillmentPolicyId: ebay.fulfillment_policy_id,
            paymentPolicyId: ebay.payment_policy_id,
            returnPolicyId: ebay.return_policy_id
          }
        })
      });
      const offer = readJson<{ offerId?: string }>(offerResponse);
      if (offerResponse.status >= 400 || !offer?.offerId) throw new Error('eBay rejected the offer.');

      const published = await http({
        method: 'POST',
        url: `${baseUrl}/sell/inventory/v1/offer/${offer.offerId}/publish`,
        headers: authHeaders(token)
      });
      const result = readJson<{ listingId?: string }>(published);
      if (published.status >= 400 || !result?.listingId) throw new Error('eBay did not publish the offer.');
      const host = baseUrl.includes('sandbox') ? 'https://www.sandbox.ebay.com' : 'https://www.ebay.com';
      return { external_id: result.listingId, url: `${host}/itm/${result.listingId}`, offer_id: offer.offerId };
    },

    async revise(listing) {
      requireReady(listing);
      if (!listing.offerId) throw new Error('This eBay listing has no offer to revise.');
      const itemResponse = await http({
        method: 'PUT',
        url: `${baseUrl}/sell/inventory/v1/inventory_item/${encodeURIComponent(listing.sku)}`,
        headers: authHeaders(token),
        body: JSON.stringify(inventoryBody(listing))
      });
      if (itemResponse.status >= 400) throw new Error('eBay rejected the inventory update.');
      const offerResponse = await http({
        method: 'PUT',
        url: `${baseUrl}/sell/inventory/v1/offer/${listing.offerId}`,
        headers: authHeaders(token),
        body: JSON.stringify({
          pricingSummary: { price: { value: listing.price.toFixed(2), currency: 'USD' } }
        })
      });
      if (offerResponse.status >= 400) throw new Error('eBay rejected the price update.');
    },

    async end(listing) {
      if (!listing.offerId) throw new Error('This eBay listing has no offer to end.');
      const response = await http({
        method: 'POST',
        url: `${baseUrl}/sell/inventory/v1/offer/${listing.offerId}/withdraw`,
        headers: authHeaders(token)
      });
      if (response.status >= 400) throw new Error('eBay did not end the listing.');
    },

    async salesSince(since) {
      const filter = `creationdate:[${since.toISOString()}..]`;
      const response = await http({
        method: 'GET',
        url: `${baseUrl}/sell/fulfillment/v1/order?filter=${encodeURIComponent(filter)}`,
        headers: authHeaders(token, false)
      });
      const body = readJson<{ orders?: Array<{ lineItems?: Array<{ legacyItemId?: string }> }> }>(response);
      if (response.status >= 400 || !body) throw new Error('eBay order lookup failed.');
      return (body.orders ?? []).flatMap((order) =>
        (order.lineItems ?? []).flatMap((line) => line.legacyItemId ? [{ external_id: line.legacyItemId }] : [])
      );
    }
  };
};

export const ebayAdapterFor = (
  token: string,
  settings: ConnectionSettings,
  sandbox: boolean,
  http: MarketplaceHttp = fetchHttp
) => createEbayAdapter(http, sandbox ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com', token, settings);
