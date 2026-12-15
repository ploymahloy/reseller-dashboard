import type { CreateAcquisitionRequest } from '@server/acquisition/acquisition.schema';
import { ItemCondition, type Item } from '@server/item/item.schema';

import { readLineCost } from './money';

export type ItemLineDraft = {
  key: number;
  name: string;
  sku: string;
  condition: Item['condition'] | '';
  quantity: string;
  allocated_cost: string;
};

export type AcquisitionPayload = Omit<CreateAcquisitionRequest, 'purchase_date'> & {
  purchase_date: string;
};

export const emptyItemLine = (key: number): ItemLineDraft => ({
  key,
  name: '',
  sku: '',
  condition: '',
  quantity: '1',
  allocated_cost: '',
});

export const lineQuantity = (line: Pick<ItemLineDraft, 'quantity'>) => {
  const quantity = Number(line.quantity);
  return Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
};

export const buildAcquisitionPayload = ({
  supplier_name,
  purchase_date,
  purchase_price,
  freight_cost,
  manifest,
  notes,
  itemLines,
}: {
  supplier_name: string;
  purchase_date: string;
  purchase_price: number;
  freight_cost: number;
  manifest: string | null;
  notes: string;
  itemLines: readonly ItemLineDraft[];
}): AcquisitionPayload => ({
  supplier_name,
  purchase_date,
  purchase_price,
  freight_cost,
  manifest,
  notes,
  items: itemLines.map((line) => {
    const item = {
      name: line.name,
      sku: line.sku,
      condition: ItemCondition.parse(line.condition),
      status: 'purchased' as const,
      quantity: Number(line.quantity),
    };
    const cost = readLineCost(line.allocated_cost);
    return cost === undefined || cost === null ? item : { ...item, allocated_cost: cost };
  }),
});
