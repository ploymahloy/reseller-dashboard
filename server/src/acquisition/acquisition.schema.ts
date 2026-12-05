import { z } from 'zod';

import { AcquisitionItemLine, MAX_ITEMS_PER_ACQUISITION } from '@/item/item.schema.js';
import { JsonPrimitiveSchema, SafeCoercedDateSchema, SortOrder } from '@/shared/schema.js';
import { SupplierName } from '@/supplier/supplier.schema.js';

export const ManifestRowSchema = z.record(z.string().min(1), JsonPrimitiveSchema.optional());
export const ManifestJsonbSchema = z.array(ManifestRowSchema).min(1);

export type ManifestRow = z.infer<typeof ManifestRowSchema>;
export type ManifestJsonb = z.infer<typeof ManifestJsonbSchema>;

export const Acquisition = z.object({
  id: z.number(),
  supplier_name: SupplierName,
  purchase_date: SafeCoercedDateSchema,
  purchase_price: z.number().nonnegative({ error: 'Purchase price cannot be negative.' }),
  freight_cost: z.number().nonnegative({ error: 'Freight cost cannot be negative.' }),
  manifest: ManifestJsonbSchema.nullable(),
  notes: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Acquisition = z.infer<typeof Acquisition>;

export const CreateAcquisitionRequest = Acquisition.omit({
  id: true,
  created_at: true,
  updated_at: true
}).extend({
  freight_cost: z.number().nonnegative({ error: 'Freight cost cannot be negative.' }).optional(),
  manifest: ManifestJsonbSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  items: z.array(AcquisitionItemLine).optional(),
}).refine(
  (body) => (body.items ?? []).reduce((total, line) => total + line.quantity, 0) <= MAX_ITEMS_PER_ACQUISITION,
  { error: `An acquisition cannot have more than ${MAX_ITEMS_PER_ACQUISITION} items in total.`, path: ['items'] }
);

export type CreateAcquisitionRequest = z.infer<typeof CreateAcquisitionRequest>;

export const AcquisitionSortField = Acquisition.keyof();
export type AcquisitionSortField = z.infer<typeof AcquisitionSortField>;

export const AcquisitionListQuerySchema = z.object({
  sort: AcquisitionSortField.optional(),
  order: SortOrder.optional()
});

export type AcquisitionListQuery = z.infer<typeof AcquisitionListQuerySchema>;
