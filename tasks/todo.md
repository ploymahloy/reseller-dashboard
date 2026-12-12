## Task 1: Add thumbnail_url to item list responses

**Description:** Extend ItemSchema with `thumbnail_url` and batch-load the first item image URL when serializing items.

**Acceptance criteria:**
- [ ] `Item` includes `thumbnail_url: string | null`
- [ ] Create/update requests cannot set `thumbnail_url`
- [ ] List/get item payloads include the first image by position, or null

**Verification:**
- [ ] Tests pass: `npm run test:unit -w server`
- [ ] Build succeeds: `npm run build -w server`

**Dependencies:** None

**Files likely touched:**
- `server/src/item/item.schema.ts`
- `server/src/item/item.service.ts`
- `server/src/item/image.service.ts`

**Estimated scope:** Small

## Task 2: API test for list thumbnail

**Description:** Cover list responses with and without images.

**Acceptance criteria:**
- [ ] Item with images returns first URL as `thumbnail_url`
- [ ] Item without images returns `thumbnail_url: null`

**Verification:**
- [ ] Tests pass: `npm run test:api -w server -- itemListApi`
- [ ] Build succeeds: `npm run build -w server`

**Dependencies:** Task 1

**Files likely touched:**
- `server/tests/api/itemListApi.test.ts`

**Estimated scope:** Small

## Task 3: ListingItemCard

**Description:** Image-forward card with caption and tooltip-style listings table quick-view.

**Acceptance criteria:**
- [ ] Dominant thumbnail or same-size placeholder
- [ ] Name, condition, list price always visible
- [ ] Hover/focus shows table: platform, price, date listed
- [ ] Listing row click opens live URL when present
- [ ] Card click opens detail handler; attention actions on resting card when relevant

**Verification:**
- [ ] Tests pass: `npm run test -w client`
- [ ] Build succeeds: `npm run build -w client`
- [ ] Manual check: hover table and card click

**Dependencies:** Task 1

**Files likely touched:**
- `client/src/pages/ListingItemCard.tsx`
- `client/src/pages/ListingItemCard.test.tsx`

**Estimated scope:** Medium

## Task 4: Wire Listed tab to card grid

**Description:** Render the card grid on the Listed tab; keep Ready to list on Table.

**Acceptance criteria:**
- [ ] Listed tab shows card grid of items
- [ ] Ready to list still uses Table
- [ ] Shared pagination/filter/sort state still drives the Listed query

**Verification:**
- [ ] Tests pass: `npm run test -w client`
- [ ] Build succeeds: `npm run build -w client`
- [ ] Manual check: both tabs

**Dependencies:** Task 3

**Files likely touched:**
- `client/src/pages/ListingsPage.tsx`

**Estimated scope:** Medium

## Task 5: Listed toolbar + polish

**Description:** Filter/sort toolbar for Listed (parity with table filters) plus empty/loading/placeholder polish.

**Acceptance criteria:**
- [ ] Listed can filter and sort without the Table chrome
- [ ] Empty and loading states render in the grid area
- [ ] Missing thumbnails use a neutral placeholder

**Verification:**
- [ ] Tests pass: `npm run test -w client && npm run test:api -w server`
- [ ] Builds succeed: `npm run build -w server && npm run build -w client`
- [ ] Manual check: filters on Listed

**Dependencies:** Task 4

**Files likely touched:**
- `client/src/pages/ListingsPage.tsx`
- `client/src/pages/ListedToolbar.tsx`

**Estimated scope:** Medium
