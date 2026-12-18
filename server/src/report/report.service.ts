import { withBusiness } from '@/auth/tenant.js';
import { db } from '@/prisma/db.js';
import { asMoney } from 'shared/utils';
import {
  type ProfitAcquisition,
  type ProfitItem,
  type ProfitReport,
  type ProfitReportQuery,
  type ProfitSupplier
} from 'shared/report.schema';

import { classifyProfitLine, itemProfit, money } from './profit.js';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

const startOfUtcDay = (value: Date) => {
  const start = new Date(value);
  start.setUTCHours(0, 0, 0, 0);
  return start;
};

const endOfUtcDay = (value: Date) => {
  const end = startOfUtcDay(value);
  end.setUTCDate(end.getUTCDate() + 1);
  return end;
};

const inRange = (value: Date | null, from?: Date, to?: Date) => {
  if (from === undefined && to === undefined) return true;
  if (value === null) return from === undefined && to === undefined;
  if (from !== undefined && value < startOfUtcDay(from)) return false;
  if (to !== undefined && value >= endOfUtcDay(to)) return false;
  return true;
};

type ItemRow = {
  id: number;
  name: string;
  sku: string;
  acquisition_id: number;
  status: ProfitItem['status'];
  allocated_cost: string;
  sold_price: string | null;
  sold_at: Date | null;
  updated_at: Date;
};

export const getProfitReport = async (businessId: number, query: ProfitReportQuery): Promise<ProfitReport> =>
  withBusiness(businessId, async () => {
    const [items, acquisitions] = await Promise.all([
      db.orm.public.Item.where({ business_id: businessId }).all(),
      db.orm.public.Acquisition.where({ business_id: businessId }).all()
    ]);

    const acquisitionById = new Map(acquisitions.map((acquisition) => [acquisition.id, acquisition]));
    const reportItems: ProfitItem[] = [];
    let revenue = 0;
    let cost = 0;
    let costOfGoodsSold = 0;
    let scrapLosses = 0;
    let incompleteSaleCount = 0;

    const acquisitionStats = new Map<number, ProfitAcquisition>();
    for (const acquisition of acquisitions) {
      acquisitionStats.set(acquisition.id, {
        id: acquisition.id,
        supplier_name: acquisition.supplier_name,
        purchase_date: new Date(acquisition.purchase_date),
        cost: money(asMoney(acquisition.purchase_price) + asMoney(acquisition.freight_cost)),
        revenue: 0,
        cost_of_goods_sold: 0,
        profit: 0,
        incomplete_sale_count: 0
      });
    }

    for (const item of items) {
      const row: ItemRow = item;
      const allocatedCost = asMoney(row.allocated_cost);
      const soldPrice = row.sold_price === null ? null : asMoney(row.sold_price);
      const acquisition = acquisitionById.get(row.acquisition_id);
      const stats = acquisitionStats.get(row.acquisition_id);
      const line = classifyProfitLine({ status: row.status, sold_price: soldPrice, allocated_cost: allocatedCost });
      const profit = itemProfit(line);

      const saleDate = line.kind === 'scrapped' ? row.updated_at : row.sold_at;
      const includeInRange = inRange(saleDate, query.sold_from, query.sold_to);

      switch (line.kind) {
        case 'incomplete_sale':
          if (includeInRange) {
            incompleteSaleCount += 1;
            if (stats) stats.incomplete_sale_count += 1;
          }
          break;
        case 'realized':
          if (includeInRange) {
            revenue += line.sold_price;
            costOfGoodsSold += allocatedCost;
            if (stats) {
              stats.revenue = money(stats.revenue + line.sold_price);
              stats.cost_of_goods_sold = money(stats.cost_of_goods_sold + allocatedCost);
            }
          }
          break;
        case 'scrapped':
          if (includeInRange) scrapLosses += allocatedCost;
          break;
        case 'excluded':
          break;
      }

      if (line.kind !== 'excluded' && includeInRange) {
        reportItems.push({
          id: row.id,
          name: row.name,
          sku: row.sku,
          acquisition_id: row.acquisition_id,
          supplier_name: acquisition?.supplier_name ?? '',
          status: row.status,
          allocated_cost: allocatedCost,
          sold_price: soldPrice,
          sold_at: row.sold_at,
          profit
        });
      }
    }

    for (const stats of acquisitionStats.values()) {
      cost += stats.cost;
      stats.profit = money(stats.revenue - stats.cost);
    }

    const suppliers = new Map<string, ProfitSupplier>();
    for (const stats of acquisitionStats.values()) {
      const current = suppliers.get(stats.supplier_name) ?? {
        supplier_name: stats.supplier_name,
        acquisition_count: 0,
        cost: 0,
        revenue: 0,
        profit: 0,
        incomplete_sale_count: 0
      };
      current.acquisition_count += 1;
      current.cost = money(current.cost + stats.cost);
      current.revenue = money(current.revenue + stats.revenue);
      current.profit = money(current.revenue - current.cost);
      current.incomplete_sale_count += stats.incomplete_sale_count;
      suppliers.set(stats.supplier_name, current);
    }

    reportItems.sort((left, right) => right.id - left.id);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(1, query.page_size ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
    const paged = query.page !== undefined || query.page_size !== undefined;
    const itemsPage = paged ? reportItems.slice((page - 1) * pageSize, page * pageSize) : reportItems;

    const realizedProfit = money(revenue - costOfGoodsSold);
    const totalCost = money(cost);
    return {
      summary: {
        revenue: money(revenue),
        cost: totalCost,
        cost_of_goods_sold: money(costOfGoodsSold),
        realized_profit: realizedProfit,
        scrap_losses: money(scrapLosses),
        net_profit: money(revenue - totalCost),
        incomplete_sale_count: incompleteSaleCount
      },
      items: itemsPage,
      page: paged ? page : 1,
      page_size: paged ? pageSize : itemsPage.length,
      total_items: reportItems.length,
      acquisitions: [...acquisitionStats.values()].sort((left, right) => right.id - left.id),
      suppliers: [...suppliers.values()].sort((left, right) => left.supplier_name.localeCompare(right.supplier_name))
    };
  });
