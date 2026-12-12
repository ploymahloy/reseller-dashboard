# Settings Slideout Design

Date: 2026-03-11

## Goal

Add a TopBar-triggered Settings slideout with an Appearance theme toggle and Market integrations (seller connect credentials and platform defaults). Remove the marketplace panel from Listings and the theme toggle from the TopBar.

## Storage

NoSQL is not appropriate. Theme is a device-local preference already persisted in `localStorage` (`reseller-dashboard.theme`). Seller OAuth tokens, Whatnot bearer tokens, and per-platform listing defaults already live in Postgres `marketplace_connection` (including JSON `settings`). A document database would add operational cost without benefit. If unstructured per-user prefs appear later, prefer Postgres `jsonb` over a second database.

OAuth app credentials (`EBAY_*`, `ETSY_*`) stay in environment variables and are not editable in the UI.

## Shell

- Gear control in TopBar `utility` replaces `ThemeToggle`.
- Opens the existing `SidePanel` titled **Settings**.
- Panel body: **Appearance**, then **Market integrations**.
- Escape, backdrop click, and close follow existing `SidePanel` behavior.
- Open state lives in layout (`Navbar`), not a route.

## Appearance

- Reuse `ThemeToggle` / `applyTheme` and `localStorage`.
- Theme switch is only in Settings, not the TopBar.

## Market integrations

- Relocate the full current `MarketplacePanel` behavior: eBay/Etsy connect and disconnect, Whatnot token, and platform defaults.
- Same `/marketplace` APIs and Postgres `marketplace_connection`. No schema change.
- Remove `<MarketplacePanel />` from Listings. Component rehomes as `MarketplaceIntegrations` under settings.

## Errors

- Keep current marketplace status messages inside the integrations section.
- Theme toggle stays local-only.

## Out of scope

- NoSQL or a new settings table
- Multi-user settings
- Editing env OAuth app credentials in the UI
- Encrypting tokens beyond current storage
