# Implementation Plan: Listed Image-Forward Grid

Source: brainstorm choice C (image-forward grid) with tooltip-style listings quick-view.

## Overview

Listed items use a responsive card grid. Every card shows a dominant thumbnail, name, condition, and list price. Hover/focus opens a tooltip-style popover with a listings table (platform, list price, date listed); row click opens the live URL; card click opens ListingDialog. Ready to list keeps the table. Item list responses include `thumbnail_url`.

## Architecture Decisions

- Listed tab only uses cards; Ready to list keeps Table
- Thumbnail on every card (placeholder when null)
- Quick view is a floating interactive popover, not an image overlay
- Date listed = `listing.created_at`
- Attention actions (Retry / Sold / confirm) stay on the resting card when relevant

## Task List

### Phase 1: Foundation
- [ ] Task 1: Add `thumbnail_url` to item list responses
- [ ] Task 2: API test for thumbnail on list

### Checkpoint: Foundation
- [ ] Server tests pass; server build clean

### Phase 2: Core Features
- [ ] Task 3: ListingItemCard with thumbnail + listings quick-view
- [ ] Task 4: Wire Listed tab to card grid

### Checkpoint: Core Features
- [ ] Manual Listed flow works

### Phase 3: Polish
- [ ] Task 5: Listed filter/sort toolbar + empty/loading states

### Checkpoint: Complete
- [ ] Client + server tests pass; builds clean

## Verification commands

- `npm run test:api -w server`
- `npm run test -w client`
- `npm run build -w server`
- `npm run build -w client`
