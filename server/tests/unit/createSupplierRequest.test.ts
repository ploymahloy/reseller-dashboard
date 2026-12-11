import { describe, expect, it } from 'vitest';

import { CreateSupplierRequest } from '@/supplier/supplier.schema.js';

describe('CreateSupplierRequest', () => {
  it('accepts a trimmed non-blank name', () => {
    expect(CreateSupplierRequest.safeParse({ name: '  Acme  ' }).success).toBe(true);
    expect(CreateSupplierRequest.parse({ name: '  Acme  ' }).name).toBe('Acme');
  });

  it('rejects a blank name', () => {
    const result = CreateSupplierRequest.safeParse({ name: '   ' });
    expect(result.success).toBe(false);
  });
});
