import { type Item } from './item.schema.js';

export const REALIZED_STATUSES = ['sold', 'shipped', 'completed'] as const;
export const REMAINING_STATUSES = [
  'purchased',
  'inspecting',
  'prep_required',
  'ready_to_list',
  'listed',
  'unlisted',
  'returned'
] as const;
export const INVENTORY_STATUSES = [
  'purchased',
  'inspecting',
  'prep_required',
  'ready_to_list',
  'unlisted',
  'returned'
] as const;

export type RealizedStatus = (typeof REALIZED_STATUSES)[number];
export type RemainingStatus = (typeof REMAINING_STATUSES)[number];
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];

export type ItemLifecycle =
  | { kind: 'inventory'; item: Item & { status: InventoryStatus } }
  | { kind: 'listed'; item: Item & { status: 'listed' } }
  | { kind: 'realized'; item: Item & { status: RealizedStatus; sold_price: number } }
  | { kind: 'incomplete_sale'; item: Item & { status: RealizedStatus; sold_price: null } }
  | { kind: 'scrapped'; item: Item & { status: 'scrapped' } };

export const isRealizedStatus = (status: string): status is RealizedStatus =>
  REALIZED_STATUSES.some((entry) => entry === status);

export const isRemainingStatus = (status: string): status is RemainingStatus =>
  REMAINING_STATUSES.some((entry) => entry === status);

export const isInventoryStatus = (status: string): status is InventoryStatus =>
  INVENTORY_STATUSES.some((entry) => entry === status);

export const classifyItem = (item: Item): ItemLifecycle => {
  if (item.status === 'scrapped') return { kind: 'scrapped', item: { ...item, status: 'scrapped' } };
  if (item.status === 'listed') return { kind: 'listed', item: { ...item, status: 'listed' } };
  if (isRealizedStatus(item.status)) {
    if (item.sold_price === null) {
      return { kind: 'incomplete_sale', item: { ...item, status: item.status, sold_price: null } };
    }
    return { kind: 'realized', item: { ...item, status: item.status, sold_price: item.sold_price } };
  }
  if (isInventoryStatus(item.status)) {
    return { kind: 'inventory', item: { ...item, status: item.status } };
  }
  const exhaustive: never = item.status;
  throw new Error(`Unhandled item status: ${exhaustive}`);
};
