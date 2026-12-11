import { describe, expect, it } from 'vitest';

import { CreateAcquisitionRequest } from '@/acquisition/acquisition.schema.js';
import { LINE_TOTALS_EXCEED_LANDED_COST, LINE_TOTALS_LEAVE_A_SHORTFALL } from '@/item/allocate.js';

describe('acquisition line totals', () => {
  it('rejects line totals that miss or exceed landed cost', () => {
    const bulkRequest = {
      supplier_name: 'Any',
      purchase_date: new Date('2026-11-21T15:00:00.000Z'),
      purchase_price: 40,
      notes: 'validation'
    };
    const lineBase = { name: 'Kirkland Peanuts', condition: 'new' as const, status: 'purchased' as const };
    const issueMessages = (result: ReturnType<typeof CreateAcquisitionRequest.safeParse>) =>
      result.success ? [] : result.error.issues.map((issue) => issue.message);

    const overAllocated = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      purchase_price: 10,
      freight_cost: 2.5,
      items: [{ ...lineBase, sku: 'sku', quantity: 1, allocated_cost: 13 }]
    });
    expect(issueMessages(overAllocated)).toContain(LINE_TOTALS_EXCEED_LANDED_COST);

    const shortfall = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      purchase_price: 10,
      items: [{ ...lineBase, sku: 'sku', quantity: 1, allocated_cost: 4 }]
    });
    expect(issueMessages(shortfall)).toContain(LINE_TOTALS_LEAVE_A_SHORTFALL);
  });

  it('caps quantity and defaults missing quantity to 1', () => {
    const bulkRequest = {
      supplier_name: 'Any',
      purchase_date: new Date('2026-11-21T15:00:00.000Z'),
      purchase_price: 40,
      notes: 'validation'
    };
    const lineBase = { name: 'Kirkland Peanuts', condition: 'new' as const, status: 'purchased' as const };

    const overCap = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      items: [
        { ...lineBase, sku: 'sku', quantity: 300, allocated_cost: 1 },
        { ...lineBase, sku: 'sku', quantity: 201, allocated_cost: 1 }
      ]
    });
    expect(overCap.success).toBe(false);

    const atCap = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      items: [{ ...lineBase, sku: 'sku', quantity: 500, allocated_cost: 40 }]
    });
    expect(atCap.success).toBe(true);

    const defaultQuantity = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      items: [{ ...lineBase, sku: 'sku', allocated_cost: 40 }]
    });
    expect(defaultQuantity.success).toBe(true);
    if (defaultQuantity.success) {
      expect(defaultQuantity.data.items?.[0]?.quantity).toBe(1);
    }
  });
});
