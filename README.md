# Reseller Dashboard

**Inventory and profit tracking for liquidation resellers.**

![Inventory screen showing a paginated table of items with name, acquisition, SKU, cost, condition, and status columns](docs/images/inventory.png)

Reseller Dashboard is a web app for businesses that buy liquidation inventory in bulk (pallets, truckloads, and mystery lots of returned or overstock goods) and resell it item by item. It follows every unit from the lot it came in to the sale it ends in, so a reseller always knows what they have, what it cost, and where it is.

## Background/Inspiration

I have been wanting to launch a product for years, but never truly "believed" in the applications that I was working on; no matter how many paying users similar apps had. This project, however, will prove to be worthwhile as I need it for my side-hustle and there are too many problems with competing apps for me to want to use them. In saying this, I'll be this app's first user; dog-fooder extraordinaire. Since I'll be using this app in production to perform essential work, I'll get to experience live feedback in context AS A USER. No more guessing about what should/should not be. I'll get to report bugs and feature requests (to myself), while comparing my product's pros and cons to those of leading competitors.

In addition to being a product that is genuinely useful, I need more full stack apps in my portfolio. I have two projects pinned in my GitHub but their scale and UI aren't up to my standards and they were more for developing my backend skills. Those will be buffed and self-hosted on my Lenovo ThinkCentre alongside this app.

> **Status:** Pre-launch, in active development. The core inventory workflow works end to end. The product is not yet publicly available. See [Roadmap](#roadmap).

## The problem

Liquidation resellers buy a lot for one price, then sell its contents across marketplaces one item at a time. Most of them track this in spreadsheets or apps that have data concurrency issues; both are detrimental to the reseller's business model:

- **Cost basis gets lost.** A $1,200 pallet plus $150 of freight becomes 80 individual items, and it is hard to know what each one actually cost, which means it is hard to know what each sale actually earned.
- **Items fall through the cracks.** Between receiving, inspecting, cleaning, listing, selling, and shipping, units sit forgotten on shelves or get listed twice.
- **Suppliers can't be compared.** Without per-lot results, there's no reliable way to tell which suppliers and lot types are worth buying again.
- **Specialized software provides convenient features that fail.** Even the leading reseller software options have significant problems with managing the state complexity of the business model's data.

## How it works

Reseller Dashboard models the business the way resellers already think about it:

1. **Suppliers.** The liquidators and marketplaces a business buys from.
2. **Acquisitions.** Each bulk purchase, with its price, freight cost, purchase date, notes, and the supplier's manifest.
3. **Items.** Every unit broken out of an acquisition, carrying its share of the lot's cost, its condition (new through salvage), and its SKU.
4. **Pipeline.** Each item moves through a status workflow (purchased, inspecting, prep required, ready to list, listed, sold, shipped, completed), with returned, unlisted, and scrapped states for the exceptions.

Because every item stays linked to the purchase it came from, cost and profit roll up from the individual unit to the lot to the supplier.

## What's built

- **Inventory view.** A searchable, sortable, paginated table of every item in the business. Users can filter by name, SKU, acquisition, condition, status, and cost range, and the filter options adapt to what is actually in their inventory.
- **Queue view.** Items that are ready to list, with an asking price and listing details. Listing an item saves the platform listings and moves it off the queue.
- **Listings view.** Items that are already listed. Editing a listing saves the platform details, and taking a listing down keeps them for the next time and returns the item to Queue. Photos upload from the listing dialog and appear on each Listed card.
- **Reports view.** Profit by item, acquisition, and supplier. Item profit is sold price minus cost. Acquisition and supplier profit is revenue minus cost. Scrap is a loss, and returns reverse the sale.
- **Inventory and acquisition backend.** Recording a purchase creates the acquisition and all of its items in one all-or-nothing transaction, and items can be updated as they move through the pipeline.
- **Design system.** A library of accessible, responsive UI components and design tokens that the rest of the product is built on, documented in Storybook.

## Roadmap

**MVP**

- [x] Acquisitions screen: record a purchase
- [x] Automatic cost allocation across a lot's items, including freight
- [x] Queue screen: list items that are ready to list
- [x] Listings screen: manage items that are already listed
- [x] Move items through the pipeline directly from the Inventory table
- [ ] "~~List item" quick action in the navigation bar~~ (covered under Queue page)

**Launch**

- [x] User accounts and authentication
- [x] Per-business data isolation (multi-tenancy)
- [x] Production server build and environment-based CORS configuration
- [ ] Hosted production and staging environments
- [ ] CI pipeline running type checks, lint, and tests on every change

- [x] Profit reporting by item, acquisition, and supplier
- [ ] Marketplace integrations to sync listings and sales
- [ ] Cross-listing feature that manages single-product listings across multiple platforms
  - [ ] Webhook to replace sales poller

## Engineering

The app role is `app_tenant`; tenant tables use row-level security on `app.business_id`, and the migration role bypasses those policies.

### Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router |
| Backend | Node.js, Express 5, TypeScript, Zod |
| Database | PostgreSQL, Prisma ORM (contract-based schema and versioned migrations) |
| Design system | Storybook 10 with accessibility checks, Vitest browser tests with Playwright |
| Tooling | npm workspaces, oxlint, tsx |

`npm run build -w shared` emits JavaScript to `shared/dist`. `npm run build -w server` emits JavaScript to `server/dist` (TypeScript compile plus `@/` path rewrite). `npm start` runs that build. Set `CLIENT_ORIGIN` to the browser origin that may call the API with credentials (CORS) and that marketplace OAuth should redirect back to; it defaults to `http://localhost:5173`.

### Architecture

```
reseller-dashboard/
├── shared/                 Zod schemas, inferred types, and utilities used by client and server
├── client/                 React single-page app
│   └── src/
│       ├── api/            Typed request layer returning a Result type
│       ├── components/     Design system components, each with Storybook stories
│       ├── layout/         App shell and navigation
│       ├── pages/          Route-level screens
│       └── tokens/         Color, spacing, and typography tokens
└── server/                 Express API
    ├── migrations/         Versioned database migrations and schema snapshots
    ├── tests/              Integration tests against a real database
    └── src/
        ├── acquisition/    One folder per domain: router and service
        ├── item/
        ├── supplier/
        ├── prisma/         Database schema (contract.prisma) and client
        └── shared/         Server-only helpers such as CORS origin
```

The server is organized by domain, and each domain is split into layers:

- `*.router.ts` handles HTTP: parsing input, calling the service, and translating errors into status codes.
- `*.service.ts` holds the business logic and database queries.

Zod schemas and the TypeScript types inferred from them live in the `shared` workspace. The client and the server both import that package, so the frontend and the API share one definition of every request and response.

### Data model

```
Supplier 1 ──── * Acquisition 1 ──── * Item
```

Because the product's numbers are financial, data integrity is enforced in the database, not just the application:

- Money is stored as `NUMERIC(12, 2)` so costs never pick up floating-point rounding errors
- `CHECK` constraints reject blank names and SKUs and negative money values
- Item condition and status are native Postgres enums
- Foreign keys use `ON DELETE RESTRICT`, so purchase history can never be orphaned
- Triggers keep `updated_at` accurate regardless of which code path writes a row
- Indexes cover the inventory screen's common filters (`LOWER(sku)`, `status`, and `acquisition_id` with `status`)

### API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/supplier` | List suppliers |
| `POST` | `/supplier` | Create a supplier |
| `POST` | `/acquisition` | Create an acquisition and its items in one transaction |
| `GET` | `/items` | Paginated, sortable, filterable item list, including each item's list price, listing URL, and thumbnail URL |
| `GET` | `/items/:id/images` | Item photo gallery in cover-first order |
| `POST` | `/items/:id/images` | Upload one JPEG, PNG, or WebP photo (`file` field, 8 MB max, 8 photos max) |
| `PUT` | `/items/:id/images` | Replace the gallery with public https image URLs |
| `PUT` | `/items/:id/images/order` | Reorder gallery photos by id |
| `DELETE` | `/items/:id/images/:imageId` | Remove one photo and its stored file |
| `GET` | `/media/:storageKey` | Serve an uploaded listing photo |
| `GET` | `/items/quantities` | Item counts per SKU |
| `PATCH` | `/items/:id` | Update an item, such as advancing its status or setting its list price |
| `POST` | `/listings/:id/sold` | Mark a listing sold. Body requires `sold_price`. |
| `GET` | `/reports/profit` | Profit summary and rollups by item, acquisition, and supplier. Optional `sold_from`, `sold_to`, `page`, and `page_size`. |

`GET /items` accepts `page`, `page_size` (max 100), `sort`, `order`, and a filter for any item field, plus `allocated_cost_max` and `list_price_max` for range queries. Along with the page of items, it returns the total count, the highest cost, the highest list price, and the statuses and conditions present in the data, so the UI can build filters that match the user's actual inventory. A listed item must have a list price and a listing URL. `listing_url` is a non-null string: empty until the item is listed, then an http or https URL. `PATCH /items/:id` returns `400` when a status change to `listed` would leave either one empty. A status change to `sold`, `shipped`, or `completed` requires `sold_price`. Marketplace-polled sales default `sold_price` to the listing price.

Listing photos are stored on disk in `IMAGE_DIR` (default `server/data/images`). The gallery URL stored in the database is `${PUBLIC_API_URL}/media/:storageKey` and has no signature. `PUBLIC_API_URL` defaults to `http://localhost:3000`. The browser loads that URL with the session cookie. Publish appends a 15-minute signature because marketplace servers fetch the bytes themselves. Each item can have up to 8 JPEG, PNG, or WebP photos, 8 MB each. The first photo is the Listed card thumbnail.

Validation failures return `400`, and database constraint violations are mapped to specific responses (for example, a duplicate supplier returns `409` and a missing supplier returns `404`) instead of a generic server error.

### Quality

- **Integration tests against a real database.** The server suite runs against Postgres rather than mocks. Every write happens inside a transaction that is rolled back at the end, and the suite then verifies the data matches its starting state. The tests cover case-insensitive supplier matching, search wildcard escaping, money precision, item updates, and duplicate handling.
- **Component tests.** Design system components are tested in a real headless browser through Storybook and Vitest, with automated accessibility checks.
- **E2E tests.** Playwright covers critical reseller workflows (acquisitions, item edits, listing, takedown, sold, profit reports) against the real stack. Prerequisites: Docker Postgres on port 5433, migrations applied (`npm run db:update`), and `server/.env` configured (see `server/.env.docker.example`). The suite starts the API on `:3001` and the Vite client on `:5174` (so a local `npm run dev` on `:3000` and `:5173` can keep running). Optional overrides live in `e2e/.env` (see `e2e/.env.example`). Install the browser once with `npx playwright install chromium`, then run `npm run test:e2e`.
- **Development seed.** `npm run db:seed` fills the existing ADMIN account with demo suppliers, acquisitions, pipeline items, listings, photos, and reportable sales so every screen has something to show. The target email defaults to `patrick.mahloy@gmail.com` and can be overridden with `SEED_EMAIL`. If that business already has any supplier, acquisition, or item, the script skips and leaves the existing rows unchanged.
- **Strict TypeScript** across the client and server, including `noUncheckedIndexedAccess`.
