import { describe, expect, it } from 'vitest';

import { buildAcquisitionPayload, emptyItemLine, lineQuantity } from './itemLines';

describe('lineQuantity', () => {
  it('parses positive integers', () => {
    expect(lineQuantity({ ...emptyItemLine(0), quantity: '3' })).toBe(3);
  });

  it('treats invalid quantities as zero', () => {
    expect(lineQuantity({ ...emptyItemLine(0), quantity: '0' })).toBe(0);
    expect(lineQuantity({ ...emptyItemLine(0), quantity: '1.5' })).toBe(0);
    expect(lineQuantity({ ...emptyItemLine(0), quantity: '' })).toBe(0);
  });
});

describe('emptyItemLine', () => {
  it('returns a blank draft with the given key', () => {
    expect(emptyItemLine(7)).toEqual({
      key: 7,
      name: '',
      sku: '',
      condition: '',
      quantity: '1',
      allocated_cost: '',
    });
  });
});

describe('buildAcquisitionPayload', () => {
  it('maps draft lines into acquisition items and omits auto-split costs', () => {
    const payload = buildAcquisitionPayload({
      supplier_name: 'Acme',
      purchase_date: '2026-12-11',
      purchase_price: 10,
      freight_cost: 1.5,
      manifest: null,
      notes: 'probe',
      itemLines: [
        {
          key: 0,
          name: 'Widget',
          sku: 'W-1',
          condition: 'new',
          quantity: '2',
          allocated_cost: '',
        },
        {
          key: 1,
          name: 'Gadget',
          sku: 'G-1',
          condition: 'used_good',
          quantity: '1',
          allocated_cost: '3.25',
        },
      ],
    });

    expect(payload).toEqual({
      supplier_name: 'Acme',
      purchase_date: '2026-12-11',
      purchase_price: 10,
      freight_cost: 1.5,
      manifest: null,
      notes: 'probe',
      items: [
        {
          name: 'Widget',
          sku: 'W-1',
          condition: 'new',
          status: 'purchased',
          quantity: 2,
        },
        {
          name: 'Gadget',
          sku: 'G-1',
          condition: 'used_good',
          status: 'purchased',
          quantity: 1,
          allocated_cost: 3.25,
        },
      ],
    });
  });

  it('trims an empty manifest to null via caller-supplied value', () => {
    const payload = buildAcquisitionPayload({
      supplier_name: 'Acme',
      purchase_date: '2026-12-11',
      purchase_price: 1,
      freight_cost: 0,
      manifest: null,
      notes: '',
      itemLines: [],
    });
    expect(payload.manifest).toBeNull();
    expect(payload.items).toEqual([]);
  });
});
