import type { ItemCondition } from '../item/item.schema.js';
import type { ConnectionSettings } from './marketplace.schema.js';
import { fetchHttp, readJson, type MarketplaceHttp } from './http.js';
import type { ListingContext, MarketplaceAdapter, PublishedListing } from './ebay.js';

const whenMade = (condition: ItemCondition) => condition === 'new' ? '2020_2026' : '2010_2019';

export const createEtsyAdapter = (
  http: MarketplaceHttp,
  token: string,
  settings: ConnectionSettings,
  root = 'https://api.etsy.com'
): MarketplaceAdapter => {
  const shopId = settings.etsy?.shop_id;
  const shippingProfileId = settings.etsy?.shipping_profile_id;

  const requireReady = (listing: ListingContext) => {
    if (!shopId || !shippingProfileId) throw new Error('Save an Etsy shipping profile before publishing.');
    if (listing.images.length === 0) throw new Error('Add an https image before publishing to Etsy.');
    if (!listing.categoryId) throw new Error('Choose an Etsy taxonomy before publishing.');
  };

  return {
    async publish(listing) {
      requireReady(listing);
      const created = await http({
        method: 'POST',
        url: `${root}/v3/application/shops/${shopId}/listings`,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          quantity: 1,
          title: listing.title,
          description: listing.description,
          price: listing.price,
          who_made: 'someone_else',
          when_made: whenMade(listing.condition),
          taxonomy_id: Number(listing.categoryId),
          shipping_profile_id: Number(shippingProfileId)
        })
      });
      const listingBody = readJson<{ listing_id?: number; url?: string }>(created);
      if (created.status >= 400 || !listingBody?.listing_id) throw new Error('Etsy rejected the listing.');

      for (const image of listing.images) {
        const uploaded = await http({
          method: 'POST',
          url: `${root}/v3/application/shops/${shopId}/listings/${listingBody.listing_id}/images`,
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ image_url: image })
        });
        if (uploaded.status >= 400) throw new Error('Etsy rejected an image.');
      }

      const externalId = String(listingBody.listing_id);
      return {
        external_id: externalId,
        url: listingBody.url ?? `https://www.etsy.com/listing/${externalId}`
      } satisfies PublishedListing;
    },

    async revise(listing) {
      requireReady(listing);
      if (!listing.externalId) throw new Error('This Etsy listing has not been published.');
      const response = await http({
        method: 'PATCH',
        url: `${root}/v3/application/shops/${shopId}/listings/${listing.externalId}`,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ title: listing.title, price: listing.price })
      });
      if (response.status >= 400) throw new Error('Etsy rejected the listing update.');
    },

    async end(listing) {
      if (!listing.externalId) throw new Error('This Etsy listing has not been published.');
      const response = await http({
        method: 'PATCH',
        url: `${root}/v3/application/shops/${shopId}/listings/${listing.externalId}`,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ state: 'inactive' })
      });
      if (response.status >= 400) throw new Error('Etsy did not deactivate the listing.');
    },

    async salesSince() {
      const response = await http({
        method: 'GET',
        url: `${root}/v3/application/shops/${shopId}/receipts`,
        headers: { authorization: `Bearer ${token}` }
      });
      const body = readJson<{ results?: Array<{ transactions?: Array<{ listing_id?: number }> }> }>(response);
      if (response.status >= 400 || !body) throw new Error('Etsy receipt lookup failed.');
      return (body.results ?? []).flatMap((receipt) =>
        (receipt.transactions ?? []).flatMap((transaction) =>
          transaction.listing_id ? [{ external_id: String(transaction.listing_id) }] : []
        )
      );
    }
  };
};

export const etsyAdapterFor = (
  token: string,
  settings: ConnectionSettings,
  http: MarketplaceHttp = fetchHttp,
  root?: string
) => createEtsyAdapter(http, token, settings, root);
