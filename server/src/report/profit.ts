import { type ItemStatus } from 'shared/item.schema';
import {
  isRealizedStatus,
  isRemainingStatus,
  REALIZED_STATUSES,
  REMAINING_STATUSES,
  type RealizedStatus,
  type RemainingStatus
} from 'shared/item.lifecycle';

export {
  isRealizedStatus,
  isRemainingStatus,
  REALIZED_STATUSES,
  REMAINING_STATUSES,
  type RealizedStatus,
  type RemainingStatus
};

export type ProfitLine =
  | { kind: 'realized'; status: RealizedStatus; sold_price: number; allocated_cost: number }
  | { kind: 'incomplete_sale'; status: RealizedStatus; sold_price: null; allocated_cost: number }
  | { kind: 'scrapped'; status: 'scrapped'; allocated_cost: number }
  | { kind: 'excluded'; status: RemainingStatus; allocated_cost: number };

export type ProfitLineInput = {
  status: ItemStatus | string;
  sold_price: number | null;
  allocated_cost: number;
};

export const classifyProfitLine = (item: ProfitLineInput): ProfitLine => {
  if (item.status === 'scrapped') {
    return { kind: 'scrapped', status: 'scrapped', allocated_cost: item.allocated_cost };
  }
  if (isRealizedStatus(item.status)) {
    if (item.sold_price === null) {
      return {
        kind: 'incomplete_sale',
        status: item.status,
        sold_price: null,
        allocated_cost: item.allocated_cost
      };
    }
    return {
      kind: 'realized',
      status: item.status,
      sold_price: item.sold_price,
      allocated_cost: item.allocated_cost
    };
  }
  if (isRemainingStatus(item.status)) {
    return { kind: 'excluded', status: item.status, allocated_cost: item.allocated_cost };
  }
  throw new Error(`Unhandled profit status: ${item.status}`);
};

const isProfitLine = (item: ProfitLine | ProfitLineInput): item is ProfitLine => 'kind' in item;

export const itemProfit = (item: ProfitLine | ProfitLineInput): number | null => {
  const line = isProfitLine(item) ? item : classifyProfitLine(item);
  switch (line.kind) {
    case 'realized':
      return Math.round((line.sold_price - line.allocated_cost) * 100) / 100;
    case 'scrapped':
      return -line.allocated_cost;
    case 'incomplete_sale':
    case 'excluded':
      return null;
  }
};

export const money = (value: number): number => Math.round(value * 100) / 100;
