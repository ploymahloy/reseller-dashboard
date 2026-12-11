import { describe, expect, it } from 'vitest';

import {
  blankShareHint,
  explicitSplitHint,
  landedCost,
  lineCostHint,
  previewAllocation,
  readLineCost,
  readMoney,
} from './costs';
import { emptyItemLine } from './itemLines';

describe('readMoney', () => {
  it('parses valid money strings', () => {
    expect(readMoney('10')).toBe(10);
    expect(readMoney('10.5')).toBe(10.5);
    expect(readMoney('10.50')).toBe(10.5);
  });

  it('rejects invalid money strings', () => {
    expect(readMoney('')).toBeUndefined();
    expect(readMoney('10.555')).toBeUndefined();
    expect(readMoney('abc')).toBeUndefined();
  });
});

describe('readLineCost', () => {
  it('treats blank as auto-split', () => {
    expect(readLineCost('')).toBeUndefined();
  });

  it('parses valid line totals', () => {
    expect(readLineCost('12.34')).toBe(12.34);
  });

  it('marks invalid input as null', () => {
    expect(readLineCost('12.345')).toBeNull();
    expect(readLineCost('nope')).toBeNull();
  });
});

describe('landedCost', () => {
  it('sums purchase and freight in cents', () => {
    expect(landedCost(10.1, 2.2)).toBe(12.3);
  });

  it('returns undefined when either side is missing', () => {
    expect(landedCost(undefined, 1)).toBeUndefined();
    expect(landedCost(1, undefined)).toBeUndefined();
  });
});

describe('split hints', () => {
  it('omits explicit split hint for a single unit', () => {
    expect(explicitSplitHint(1, 100)).toBeUndefined();
  });

  it('describes even and remainder splits', () => {
    expect(explicitSplitHint(2, 100)).toBe('2 items at $0.50 each');
    expect(explicitSplitHint(3, 100)).toBe('3 items at $0.33 each, plus 1 cent on the first 1');
  });

  it('prefixes blank share hints', () => {
    expect(blankShareHint(1, 250)).toBe('Share of the remainder: $2.50');
    expect(blankShareHint(2, 100)).toBe('Share of the remainder: 2 items at $0.50 each');
  });
});

describe('previewAllocation', () => {
  it('returns undefined until purchase, freight, and lines are ready', () => {
    expect(previewAllocation(undefined, 1, [emptyItemLine(0)])).toBeUndefined();
    expect(previewAllocation(1, undefined, [emptyItemLine(0)])).toBeUndefined();
    expect(previewAllocation(1, 0, [])).toBeUndefined();
  });

  it('returns undefined when a line quantity or cost is invalid', () => {
    const line = { ...emptyItemLine(0), quantity: '0', allocated_cost: '' };
    expect(previewAllocation(10, 0, [line])).toBeUndefined();

    const badCost = { ...emptyItemLine(1), allocated_cost: 'x' };
    expect(previewAllocation(10, 0, [badCost])).toBeUndefined();
  });

  it('returns allocated lines when totals fit', () => {
    const line = { ...emptyItemLine(0), quantity: '2', allocated_cost: '' };
    const preview = previewAllocation(10, 0, [line]);
    expect(preview).toEqual({
      lines: [{ quantity: 2, allocated_cost: 10 }],
    });
  });

  it('returns an allocation error message when totals exceed landed cost', () => {
    const line = { ...emptyItemLine(0), quantity: '1', allocated_cost: '20' };
    expect(previewAllocation(10, 0, [line])).toEqual({
      error: 'Line totals cannot exceed purchase price plus freight.',
    });
  });
});

describe('lineCostHint', () => {
  it('returns undefined for invalid quantity or cost text', () => {
    expect(lineCostHint({ ...emptyItemLine(0), quantity: '0' }, 0, undefined)).toBeUndefined();
    expect(lineCostHint({ ...emptyItemLine(0), allocated_cost: 'bad' }, 0, undefined)).toBeUndefined();
  });

  it('describes an explicit line total split', () => {
    const line = { ...emptyItemLine(0), quantity: '2', allocated_cost: '1.00' };
    expect(lineCostHint(line, 0, undefined)).toBe('2 items at $0.50 each');
  });

  it('describes the blank-share remainder from a preview', () => {
    const line = { ...emptyItemLine(0), quantity: '2', allocated_cost: '' };
    const preview = previewAllocation(10, 0, [line]);
    expect(lineCostHint(line, 0, preview)).toBe('Share of the remainder: 2 items at $5.00 each');
  });

  it('falls back to the auto-split prompt when allocation is not ready', () => {
    const line = { ...emptyItemLine(0), quantity: '1', allocated_cost: '' };
    expect(lineCostHint(line, 0, undefined)).toBe('Leave blank to split the remaining landed cost');
  });
});
