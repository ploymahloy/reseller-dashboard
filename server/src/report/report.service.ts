import { withBusiness } from '@/auth/tenant.js';
import { db } from '@/prisma/db.js';
import { asMoney } from '@/shared/utils.js';

import { isRealizedStatus, isRemainingStatus, itemProfit, money } from './profit.js';
import {
  type ProfitAcquisition,
  type ProfitItem,
  type ProfitReport,
  type ProfitReportQuery,
  type ProfitSupplier
} from './report.schema.js';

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
    let costOfGoodsSold = 0;
    let scrapLosses = 0;
    let remainingInventoryCost = 0;
    let incompleteSaleCount = 0;

    const acquisitionStats = new Map<number, ProfitAcquisition>();
    for (const acquisition of acquisitions) {
      acquisitionStats.set(acquisition.id, {
        id: acquisition.id,
        supplier_name: acquisition.supplier_name,
        purchase_date: new Date(acquisition.purchase_date),
        landed_cost: money(asMoney(acquisition.purchase_price) + asMoney(acquisition.freight_cost)),
        revenue: 0,
        cost_of_goods_sold: 0,
        profit: 0,
        remaining_cost: 0,
        incomplete_sale_count: 0
      });
    }

    for (const row of items as ItemRow[]) {
      const allocatedCost = asMoney(row.allocated_cost);
      const soldPrice = row.sold_price === null ? null : asMoney(row.sold_price);
      const acquisition = acquisitionById.get(row.acquisition_id);
      const stats = acquisitionStats.get(row.acquisition_id);
      const profit = itemProfit({ status: row.status, sold_price: soldPrice, allocated_cost: allocatedCost });

      if (isRemainingStatus(row.status)) {
        remainingInventoryCost += allocatedCost;
        if (stats) stats.remaining_cost = money(stats.remaining_cost + allocatedCost);
      }

      const saleDate = row.status === 'scrapped' ? row.updated_at : row.sold_at;
      const includeInRange = inRange(saleDate, query.sold_from, query.sold_to);
      const incomplete = isRealizedStatus(row.status) && soldPrice === null;
      const realized = isRealizedStatus(row.status) && soldPrice !== null;
      const scrapped = row.status === 'scrapped';

      if (incomplete && includeInRange) {
        incompleteSaleCount += 1;
        if (stats) stats.incomplete_sale_count += 1;
      }

      if (realized && includeInRange && soldPrice !== null) {
        revenue += soldPrice;
        costOfGoodsSold += allocatedCost;
        if (stats) {
          stats.revenue = money(stats.revenue + soldPrice);
          stats.cost_of_goods_sold = money(stats.cost_of_goods_sold + allocatedCost);
        }
      }

      if (scrapped && includeInRange) {
        scrapLosses += allocatedCost;
      }

      if ((realized || incomplete || scrapped) && includeInRange) {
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
      const scrapForLot = reportItems
        .filter((item) => item.acquisition_id === stats.id && item.status === 'scrapped')
        .reduce((total, item) => total + item.allocated_cost, 0);
      stats.profit = money(stats.revenue - stats.cost_of_goods_sold - scrapForLot);
      stats.remaining_cost = money(stats.remaining_cost);
    }

    const suppliers = new Map<string, ProfitSupplier>();
    for (const stats of acquisitionStats.values()) {
      const current = suppliers.get(stats.supplier_name) ?? {
        supplier_name: stats.supplier_name,
        acquisition_count: 0,
        spend: 0,
        revenue: 0,
        profit: 0,
        remaining_cost: 0,
        incomplete_sale_count: 0
      };
      current.acquisition_count += 1;
      current.spend = money(current.spend + stats.landed_cost);
      current.revenue = money(current.revenue + stats.revenue);
      current.profit = money(current.profit + stats.profit);
      current.remaining_cost = money(current.remaining_cost + stats.remaining_cost);
      current.incomplete_sale_count += stats.incomplete_sale_count;
      suppliers.set(stats.supplier_name, current);
    }

    reportItems.sort((left, right) => right.id - left.id);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(1, query.page_size ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
    const paged = query.page !== undefined || query.page_size !== undefined;
    const itemsPage = paged ? reportItems.slice((page - 1) * pageSize, page * pageSize) : reportItems;

    const realizedProfit = money(revenue - costOfGoodsSold);
    return {
      summary: {
        revenue: money(revenue),
        cost_of_goods_sold: money(costOfGoodsSold),
        realized_profit: realizedProfit,
        scrap_losses: money(scrapLosses),
        net_profit: money(realizedProfit - scrapLosses),
        remaining_inventory_cost: money(remainingInventoryCost),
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
