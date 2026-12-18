import type { ConnectionSettings } from 'shared/marketplace.schema';
import { fetchHttp, readJson, type MarketplaceHttp } from './http.js';
import type { ListingContext, MarketplaceAdapter } from './ebay.js';

const WHATNOT_ROOT = 'https://api.whatnot.com/seller-api/rest/v2';

export const createWhatnotAdapter = (
  http: MarketplaceHttp,
  token: string,
  settings: ConnectionSettings,
  baseUrl = WHATNOT_ROOT
): MarketplaceAdapter => {
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const dimensionsFor = (listing: ListingContext) => listing.dimensions ?? settings.whatnot;

  const requireReady = (listing: ListingContext) => {
    if (!dimensionsFor(listing)) throw new Error('Save Whatnot weight and dimensions before publishing.');
    if (listing.images.length === 0) throw new Error('Add an https image before publishing to Whatnot.');
    if (!listing.categoryId) throw new Error('Choose a Whatnot category before publishing.');
  };

  return {
    async publish(listing) {
      requireReady(listing);
      const dimensions = dimensionsFor(listing);
      if (!dimensions) throw new Error('Save Whatnot weight and dimensions before publishing.');
      const created = await http({
        method: 'POST',
        url: `${baseUrl}/products`,
        headers,
        body: JSON.stringify({
          title: listing.title,
          description: listing.description,
          category: { id: listing.categoryId },
          external_id: listing.sku,
          media: listing.images.map((url) => ({ url })),
          dimension_profile: {
            dimensions: {
              length: dimensions.length,
              width: dimensions.width,
              height: dimensions.height,
              unit: dimensions.dimension_unit
            },
            weight: { value: dimensions.weight, unit: dimensions.weight_unit }
          }
        })
      });
      const product = readJson<{ id?: string; url?: string }>(created);
      if (created.status >= 400 || !product?.id) throw new Error('Whatnot rejected the product.');

      const variantsResponse = await http({
        method: 'GET',
        url: `${baseUrl}/products/${product.id}/variants`,
        headers
      });
      const variantsBody = readJson<{ variants?: Array<{ id?: string }> }>(variantsResponse);
      const variantId = variantsBody?.variants?.[0]?.id;
      if (!variantId) throw new Error('Whatnot did not return a variant.');

      const priced = await http({
        method: 'PATCH',
        url: `${baseUrl}/products/${product.id}/variants`,
        headers,
        body: JSON.stringify({
          variants: [{ id: variantId, price: { amount: listing.price.toFixed(2), currency: 'USD' } }]
        })
      });
      if (priced.status >= 400) throw new Error('Whatnot rejected the price.');

      const stocked = await http({
        method: 'POST',
        url: `${baseUrl}/inventory/set`,
        headers,
        body: JSON.stringify({ inventory: [{ variant_id: variantId, quantity: 1 }] })
      });
      if (stocked.status >= 400) throw new Error('Whatnot rejected the inventory.');

      const merchandised = await http({
        method: 'POST',
        url: `${baseUrl}/merchandising/products/${product.id}`,
        headers,
        body: JSON.stringify({ transaction_type: 'buy_it_now', reserve_for_live: false })
      });
      if (merchandised.status >= 400) throw new Error('Whatnot did not publish the product.');

      return {
        external_id: product.id,
        url: product.url ?? `https://www.whatnot.com/products/${product.id}`
      };
    },

    async revise(listing) {
      if (!listing.externalId) throw new Error('This Whatnot product has not been published.');
      const variantsResponse = await http({
        method: 'GET',
        url: `${baseUrl}/products/${listing.externalId}/variants`,
        headers
      });
      const variantsBody = readJson<{ variants?: Array<{ id?: string }> }>(variantsResponse);
      const variantId = variantsBody?.variants?.[0]?.id;
      if (!variantId) throw new Error('Whatnot did not return a variant.');
      const priced = await http({
        method: 'PATCH',
        url: `${baseUrl}/products/${listing.externalId}/variants`,
        headers,
        body: JSON.stringify({
          variants: [{ id: variantId, price: { amount: listing.price.toFixed(2), currency: 'USD' } }]
        })
      });
      if (priced.status >= 400) throw new Error('Whatnot rejected the price update.');
    },

    async end(listing) {
      if (!listing.externalId) throw new Error('This Whatnot product has not been published.');
      const response = await http({
        method: 'DELETE',
        url: `${baseUrl}/products/${listing.externalId}`,
        headers
      });
      if (response.status >= 400) throw new Error('Whatnot did not end the product.');
    },

    async salesSince() {
      const response = await http({
        method: 'GET',
        url: `${baseUrl}/orders`,
        headers
      });
      const body = readJson<{ orders?: Array<{ line_items?: Array<{ product_id?: string }> }> }>(response);
      if (response.status >= 400 || !body) throw new Error('Whatnot order lookup failed.');
      return (body.orders ?? []).flatMap((order) =>
        (order.line_items ?? []).flatMap((line) => line.product_id ? [{ external_id: line.product_id }] : [])
      );
    }
  };
};

export const whatnotAdapterFor = (
  token: string,
  settings: ConnectionSettings,
  http: MarketplaceHttp = fetchHttp
) => createWhatnotAdapter(http, token, settings);
