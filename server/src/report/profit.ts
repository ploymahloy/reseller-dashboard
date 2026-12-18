import { type ItemStatus } from '../item/item.schema.js';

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

export type RealizedStatus = (typeof REALIZED_STATUSES)[number];
export type RemainingStatus = (typeof REMAINING_STATUSES)[number];

export const isRealizedStatus = (status: string): status is RealizedStatus =>
  REALIZED_STATUSES.some((entry) => entry === status);

export const isRemainingStatus = (status: string): status is RemainingStatus =>
  REMAINING_STATUSES.some((entry) => entry === status);

export const itemProfit = (item: {
  status: ItemStatus | string;
  sold_price: number | null;
  allocated_cost: number;
}): number | null => {
  if (item.status === 'scrapped') return -item.allocated_cost;
  if (!isRealizedStatus(item.status) || item.sold_price === null) return null;
  return Math.round((item.sold_price - item.allocated_cost) * 100) / 100;
};

export const money = (value: number): number => Math.round(value * 100) / 100;
