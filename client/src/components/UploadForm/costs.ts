import { allocateAcquisitionCosts, AllocationError } from '@server/item/allocate';
import { formatCost } from '@server/shared/utils';

import { lineQuantity, type ItemLineDraft } from './itemLines';
import { readLineCost } from './money';

export { readLineCost, readMoney } from './money';

export const landedCost = (
  purchase: number | undefined,
  freight: number | undefined,
): number | undefined =>
  purchase !== undefined && freight !== undefined
    ? (Math.round(purchase * 100) + Math.round(freight * 100)) / 100
    : undefined;

export const explicitSplitHint = (quantity: number, totalCents: number) => {
  if (quantity < 2) return undefined;

  const each = formatCost(Math.floor(totalCents / quantity) / 100);
  const remainder = totalCents % quantity;
  return remainder === 0
    ? `${quantity} items at ${each} each`
    : `${quantity} items at ${each} each, plus 1 cent on the first ${remainder}`;
};

export const blankShareHint = (quantity: number, totalCents: number) => {
  const split = explicitSplitHint(quantity, totalCents);
  return split === undefined
    ? `Share of the remainder: ${formatCost(totalCents / 100)}`
    : `Share of the remainder: ${split}`;
};

export type AllocationPreview =
  | { lines: { quantity: number; allocated_cost: number }[] }
  | { error: string };

export const previewAllocation = (
  purchase: number | undefined,
  freight: number | undefined,
  itemLines: readonly Pick<ItemLineDraft, 'quantity' | 'allocated_cost'>[],
): AllocationPreview | undefined => {
  if (purchase === undefined || freight === undefined || itemLines.length === 0) return undefined;

  const lines = [];
  for (const line of itemLines) {
    const quantity = lineQuantity(line);
    const cost = readLineCost(line.allocated_cost);
    if (quantity < 1 || cost === null) return undefined;
    lines.push({ quantity, allocated_cost: cost });
  }

  try {
    return { lines: allocateAcquisitionCosts(purchase, freight, lines) };
  } catch (error) {
    if (error instanceof AllocationError) return { error: error.message };
    throw error;
  }
};

export const lineCostHint = (
  line: Pick<ItemLineDraft, 'quantity' | 'allocated_cost'>,
  index: number,
  allocation: AllocationPreview | undefined,
): string | undefined => {
  const quantity = lineQuantity(line);
  const cost = readLineCost(line.allocated_cost);
  if (quantity < 1 || cost === null) return undefined;
  if (cost !== undefined) return explicitSplitHint(quantity, Math.round(cost * 100));

  const pricedLines = allocation && 'lines' in allocation ? allocation.lines : undefined;
  const assigned = pricedLines?.[index]?.allocated_cost;
  if (assigned !== undefined) return blankShareHint(quantity, Math.round(assigned * 100));
  if (allocation && 'error' in allocation) return undefined;
  return 'Leave blank to split the remaining landed cost';
};
