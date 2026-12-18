import { type Listing, type ListingStatus } from './listing.schema.js';

export type ListingLifecycle =
  | { kind: 'draft'; listing: Listing & { status: 'draft' } }
  | { kind: 'active'; listing: Listing & { status: 'active' } }
  | { kind: 'inactive'; listing: Listing & { status: 'end_pending' | 'ended' | 'sold' } };

export type ListingKind = ListingLifecycle['kind'];

export const listingKind = (status: ListingStatus): ListingKind => {
  switch (status) {
    case 'draft':
      return 'draft';
    case 'active':
      return 'active';
    case 'end_pending':
    case 'ended':
    case 'sold':
      return 'inactive';
    default: {
      const exhaustive: never = status;
      throw new Error(`Unhandled listing status: ${exhaustive}`);
    }
  }
};

export const classifyListing = (listing: Listing): ListingLifecycle => {
  switch (listing.status) {
    case 'draft':
      return { kind: 'draft', listing: { ...listing, status: 'draft' } };
    case 'active':
      return { kind: 'active', listing: { ...listing, status: 'active' } };
    case 'end_pending':
    case 'ended':
    case 'sold':
      return { kind: 'inactive', listing: { ...listing, status: listing.status } };
    default: {
      const exhaustive: never = listing.status;
      throw new Error(`Unhandled listing status: ${exhaustive}`);
    }
  }
};
