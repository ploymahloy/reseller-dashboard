import { z } from 'zod';

import { ItemStatus } from '../item/item.schema.js';
import { SafeCoercedDateSchema } from '../shared/schema.js';

export const ProfitReportQuerySchema = z.object({
  sold_from: SafeCoercedDateSchema.optional(),
  sold_to: SafeCoercedDateSchema.optional(),
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(100).optional()
});

export type ProfitReportQuery = z.infer<typeof ProfitReportQuerySchema>;

export const ProfitItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  sku: z.string(),
  acquisition_id: z.number(),
  supplier_name: z.string(),
  status: ItemStatus,
  allocated_cost: z.number(),
  sold_price: z.number().nullable(),
  sold_at: z.coerce.date().nullable(),
  profit: z.number().nullable()
});

export type ProfitItem = z.infer<typeof ProfitItemSchema>;

export type ProfitSummary = {
  revenue: number;
  cost_of_goods_sold: number;
  realized_profit: number;
  scrap_losses: number;
  net_profit: number;
  remaining_inventory_cost: number;
  incomplete_sale_count: number;
};

export type ProfitAcquisition = {
  id: number;
  supplier_name: string;
  purchase_date: Date;
  landed_cost: number;
  revenue: number;
  cost_of_goods_sold: number;
  profit: number;
  remaining_cost: number;
  incomplete_sale_count: number;
};

export type ProfitSupplier = {
  supplier_name: string;
  acquisition_count: number;
  spend: number;
  revenue: number;
  profit: number;
  remaining_cost: number;
  incomplete_sale_count: number;
};

export type ProfitReport = {
  summary: ProfitSummary;
  items: ProfitItem[];
  page: number;
  page_size: number;
  total_items: number;
  acquisitions: ProfitAcquisition[];
  suppliers: ProfitSupplier[];
};
