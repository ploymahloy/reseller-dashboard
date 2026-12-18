import { z } from 'zod';

import { ListingSchema } from './listing.schema.js';
import { SortOrder } from './schema.js';
import { ImageUrl, ListingUrl } from './url.js';

export { isListingUrl, ListingUrl } from './url.js';

export const ItemCondition = z.enum(['new', 'like_new', 'refurbished', 'used_good', 'used_fair', 'salvage']);

export type ItemCondition = z.infer<typeof ItemCondition>;

export const ItemStatus = z.enum([
  'purchased',
  'inspecting',
  'prep_required',
  'ready_to_list',
  'listed',
  'sold',
  'shipped',
  'completed',
  'returned',
  'unlisted',
  'scrapped'
]);

export type ItemStatus = z.infer<typeof ItemStatus>;

export const ItemStatusLabel: Record<z.infer<typeof ItemStatus>, string> = {
  purchased: "Purchased",
  inspecting: "Inspecting",
  prep_required: "Prep Required",
  ready_to_list: "Ready to List",
  listed: "Listed",
  sold: "Sold",
  shipped: "Shipped",
  completed: "Completed",
  returned: "Returned",
  unlisted: "Unlisted",
  scrapped: "Scrapped"
} as const;

export const ItemConditionLabel: Record<z.infer<typeof ItemCondition>, string> = {
  new: "New",
  like_new: "Like New",
  refurbished: "Refurbished",
  used_good: "Used Good",
  used_fair: "Used Fair",
  salvage: "Salvage"
} as const;

export const ItemSchema = z.object({
  id: z.number(),
  acquisition_id: z.number(),
  name: z.string().trim().min(1, 'Name cannot be empty or contain only whitespace'),
  sku: z.string().trim().min(1, 'Sku cannot be empty or contain only whitespace'),
  condition: ItemCondition,
  allocated_cost: z.number().nonnegative({ error: 'Allocated cost cannot be negative.' }),
  list_price: z.number().nonnegative({ error: 'List price cannot be negative.' }).nullable(),
  sold_price: z.number().nonnegative({ error: 'Sold price cannot be negative.' }).nullable(),
  sold_at: z.coerce.date().nullable(),
  listing_url: ListingUrl,
  listings: z.array(ListingSchema).default([]),
  thumbnail_url: z.union([ImageUrl, z.null()]).default(null),
  status: ItemStatus.default('purchased'),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Item = z.infer<typeof ItemSchema>;

const ListPriceInput = z.union([
  z.null(),
  z.coerce.number().nonnegative({ error: 'List price cannot be negative.' })
]);

const SoldPriceInput = z.union([
  z.null(),
  z.coerce.number().nonnegative({ error: 'Sold price cannot be negative.' })
]);

const REALIZED_WRITE_STATUSES = new Set(['sold', 'shipped', 'completed']);

const refineItemWrite = (
  value: { status?: ItemStatus; list_price?: number | null; sold_price?: number | null },
  ctx: z.RefinementCtx
) => {
  if (value.status === 'listed' && value.list_price === null) {
    ctx.addIssue({
      code: 'custom',
      message: 'A listed item requires a list price.',
      path: ['list_price']
    });
  }
  if (value.status !== undefined && REALIZED_WRITE_STATUSES.has(value.status) && value.sold_price === null) {
    ctx.addIssue({
      code: 'custom',
      message: 'A sold item requires a sold price.',
      path: ['sold_price']
    });
  }
};

export const UpdateItemRequestSchema = ItemSchema.omit({ listings: true, thumbnail_url: true }).partial().extend({
  id: z.coerce.number().optional(),
  acquisition_id: z.coerce.number().optional(),
  allocated_cost: z.coerce.number().nonnegative({ error: 'Allocated cost cannot be negative.' }).optional(),
  list_price: ListPriceInput.optional(),
  sold_price: SoldPriceInput.optional(),
  listing_url: ListingUrl.optional(),
  status: ItemStatus.optional()
}).superRefine(refineItemWrite);

export type UpdateItemRequest = z.infer<typeof UpdateItemRequestSchema>;

export const CreateItemRequest = ItemSchema.omit({
  id: true,
  list_price: true,
  sold_price: true,
  sold_at: true,
  listing_url: true,
  listings: true,
  thumbnail_url: true,
  created_at: true,
  updated_at: true
});

export type CreateItemRequest = z.infer<typeof CreateItemRequest>;

export const MAX_ITEMS_PER_ACQUISITION = 500;

export const BatchUpdateItemEntrySchema = z.object({
  id: z.coerce.number(),
  name: ItemSchema.shape.name.optional(),
  sku: ItemSchema.shape.sku.optional(),
  condition: ItemCondition.optional(),
  allocated_cost: z.coerce.number().nonnegative({ error: 'Allocated cost cannot be negative.' }).optional(),
  list_price: ListPriceInput.optional(),
  sold_price: SoldPriceInput.optional(),
  listing_url: ListingUrl.optional(),
  status: ItemStatus.optional()
}).superRefine(refineItemWrite);

export type BatchUpdateItemEntry = z.infer<typeof BatchUpdateItemEntrySchema>;

export const BatchUpdateItemsRequestSchema = z.object({
  items: z
    .array(BatchUpdateItemEntrySchema)
    .min(1)
    .max(MAX_ITEMS_PER_ACQUISITION)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length, {
      error: 'Duplicate item ids are not allowed.'
    })
});

export type BatchUpdateItemsRequest = z.infer<typeof BatchUpdateItemsRequestSchema>;

export type BatchUpdateItemsResponse = {
  items: Item[];
};

export const AcquisitionItemLine = CreateItemRequest
  .omit({ acquisition_id: true, allocated_cost: true })
  .extend({
    quantity: z.number().int().min(1).max(MAX_ITEMS_PER_ACQUISITION).default(1),
    allocated_cost: z.number().nonnegative({ error: 'Allocated cost cannot be negative.' }).optional()
  });

export type AcquisitionItemLine = z.infer<typeof AcquisitionItemLine>;

export const ItemFilterSchema = z.object({
  id: z.coerce.number().optional(),
  acquisition_id: z.coerce.number().optional(),
  name: z.string().trim().min(1).optional(),
  sku: z.string().trim().min(1).optional(),
  condition: ItemCondition.optional(),
  allocated_cost: z.coerce.number().nonnegative().optional(),
  allocated_cost_max: z.coerce.number().nonnegative().optional(),
  list_price: z.coerce.number().nonnegative().optional(),
  list_price_max: z.coerce.number().nonnegative().optional(),
  listing_url: z.string().trim().min(1).optional(),
  status: ItemStatus.optional(),
  pending_takedown: z.enum(['true']).optional(),
  created_at: ItemSchema.shape.created_at.optional(),
  updated_at: ItemSchema.shape.updated_at.optional()
});

export type ItemFilter = z.infer<typeof ItemFilterSchema>;

export const ItemSortField = z.union([ItemSchema.keyof(), z.literal('date_listed')]);
export type ItemSortField = z.infer<typeof ItemSortField>;

export const ItemListQuerySchema = ItemFilterSchema.extend({
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(100).optional(),
  sort: ItemSortField.optional(),
  order: SortOrder.optional()
});

export type ItemListQuery = z.infer<typeof ItemListQuerySchema>;

export type ItemPage = {
  items: Item[];
  page: number;
  page_size: number;
  total_items: number;
  highest_allocated_cost: number;
  highest_list_price: number;
  available_statuses: ItemStatus[];
  available_conditions: ItemCondition[];
};

export const ItemQuantitySortField = z.enum(['name', 'sku', 'quantity']);
export type ItemQuantitySortField = z.infer<typeof ItemQuantitySortField>;

export const ItemQuantityQuerySchema = z.object({
  sortOnColumn: ItemQuantitySortField.optional(),
  order: SortOrder.optional()
});

export const ItemQuantitySchema = z.object({
  name: z.string(),
  sku: z.string(),
  quantity: z.number().int().nonnegative()
});

export type ItemQuantity = z.infer<typeof ItemQuantitySchema>;
