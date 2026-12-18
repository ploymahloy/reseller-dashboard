import { z } from 'zod';

export const isListingUrl = (value: string) => {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
};

export const isHttpsUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
};

export const ListingUrl = z.string().trim().refine(
  (value) => value === '' || isListingUrl(value),
  { error: 'Listing URL must be an http or https URL.' }
);

export const HttpsUrl = z.string().trim().refine(isHttpsUrl, {
  error: 'Image URL must be an https URL.'
});

export const ImageUrl = z.string().trim().refine(isListingUrl, {
  error: 'Image URL must be an http or https URL.'
});
