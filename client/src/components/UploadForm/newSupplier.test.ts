import { describe, expect, it } from 'vitest';

import { isAcquisitionSupplierReady, validateNewSupplierName } from './newSupplier';

describe('validateNewSupplierName', () => {
  it('rejects blank name or confirm', () => {
    expect(validateNewSupplierName('', '', [])).toEqual({
      ok: false,
      error: 'Enter and confirm the supplier name.',
    });
    expect(validateNewSupplierName('  ', 'Acme', [])).toEqual({
      ok: false,
      error: 'Enter and confirm the supplier name.',
    });
    expect(validateNewSupplierName('Acme', '   ', [])).toEqual({
      ok: false,
      error: 'Enter and confirm the supplier name.',
    });
  });

  it('rejects when trimmed names do not match', () => {
    expect(validateNewSupplierName('Acme', 'Acmee', [])).toEqual({
      ok: false,
      error: 'Names do not match.',
    });
  });

  it('rejects when an existing supplier matches case-insensitively', () => {
    expect(validateNewSupplierName('acme', 'acme', ['Acme'])).toEqual({
      ok: false,
      error: 'Supplier already exists.',
    });
  });

  it('accepts a trimmed unique name when confirm matches', () => {
    expect(validateNewSupplierName('  Acme  ', 'Acme', ['Costco'])).toEqual({
      ok: true,
      name: 'Acme',
    });
  });
});

describe('isAcquisitionSupplierReady', () => {
  it('locks submit while adding a new supplier', () => {
    expect(isAcquisitionSupplierReady(true, 'Acme')).toBe(false);
    expect(isAcquisitionSupplierReady(true, '')).toBe(false);
  });

  it('locks submit when no supplier is selected', () => {
    expect(isAcquisitionSupplierReady(false, '')).toBe(false);
  });

  it('unlocks submit when an existing or newly created supplier is selected', () => {
    expect(isAcquisitionSupplierReady(false, 'Acme')).toBe(true);
  });
});
