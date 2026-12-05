import { z } from 'zod';

import { allocateAcquisitionCosts, AllocationError } from '@/item/allocate.js';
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
).superRefine((body, ctx) => {
  try {
    allocateAcquisitionCosts(body.purchase_price, body.freight_cost ?? 0, body.items ?? []);
  } catch (error) {
    if (!(error instanceof AllocationError)) throw error;
    ctx.addIssue({
      code: 'custom',
      message: error.message,
      path: ['items']
    });
  }
});

export type CreateAcquisitionRequest = z.infer<typeof CreateAcquisitionRequest>;

export const AcquisitionSortField = Acquisition.keyof();
export type AcquisitionSortField = z.infer<typeof AcquisitionSortField>;

export const AcquisitionFilterSchema = z.object({
  id: z.coerce.number().optional(),
  supplier_name: z.string().trim().min(1).optional(),
  purchase_date: Acquisition.shape.purchase_date.optional(),
  purchase_price: z.coerce.number().nonnegative().optional(),
  purchase_price_max: z.coerce.number().nonnegative().optional(),
  freight_cost: z.coerce.number().nonnegative().optional(),
  freight_cost_max: z.coerce.number().nonnegative().optional(),
  notes: z.string().trim().min(1).optional()
});

export type AcquisitionFilter = z.infer<typeof AcquisitionFilterSchema>;

export const AcquisitionListQuerySchema = AcquisitionFilterSchema.extend({
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(100).optional(),
  sort: AcquisitionSortField.optional(),
  order: SortOrder.optional()
});

export type AcquisitionListQuery = z.infer<typeof AcquisitionListQuerySchema>;

export type AcquisitionPage = {
  acquisitions: Acquisition[];
  page: number;
  page_size: number;
  total_items: number;
  highest_purchase_price: number;
  highest_freight_cost: number;
};
