import { describe, expect, it } from 'vitest';

import { bindTenant } from '@/auth/tenant.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { getSuiteBusinessId } from '../helpers/SuiteAuth.js';
import { toQuery } from '../helpers/ApiQuery.js';
import { apiRequest, cookieHeader, createTestApp, withTestServer } from '../helpers/http.js';

type Listing = { id: number };
type Item = { id: number; name: string; allocated_cost: number };
type ItemPage = { items: Item[] };

type ProfitItem = {
  id: number;
  name: string;
  sku: string;
  acquisition_id: number;
  supplier_name: string;
  status: string;
  allocated_cost: number;
  sold_price: number | null;
  sold_at: string | null;
  profit: number | null;
};

type ProfitReport = {
  summary: {
    revenue: number;
    cost_of_goods_sold: number;
    realized_profit: number;
    scrap_losses: number;
    net_profit: number;
    remaining_inventory_cost: number;
    incomplete_sale_count: number;
  };
  items: ProfitItem[];
  page: number;
  page_size: number;
  total_items: number;
  acquisitions: Array<{
    id: number;
    supplier_name: string;
    landed_cost: number;
    revenue: number;
    cost_of_goods_sold: number;
    profit: number;
    remaining_cost: number;
    incomplete_sale_count: number;
  }>;
  suppliers: Array<{
    supplier_name: string;
    acquisition_count: number;
    spend: number;
    revenue: number;
    profit: number;
    remaining_cost: number;
    incomplete_sale_count: number;
  }>;
};

const seedLot = async (
  baseUrl: string,
  stamp: string,
  items: Array<{ name: string; sku: string; allocated_cost: number }>
) => {
  const supplier = `Profit ${stamp}`;
  expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: supplier })).status).toBe(201);
  const acquisitionRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
    supplier_name: supplier,
    purchase_date: '2026-12-01T15:00:00.000Z',
    purchase_price: items.reduce((total, item) => total + item.allocated_cost, 0),
    freight_cost: 0,
    notes: `profit-${stamp}`,
    items: items.map((item) => ({ ...item, condition: 'used_good', quantity: 1 }))
  });
  expect(acquisitionRes.status).toBe(201);
  const acquisition = acquisitionRes.json as { id: number };
  const page = (await apiRequest(baseUrl, 'GET', `/items${toQuery({ acquisition_id: acquisition.id, page_size: 100 })}`))
    .json as ItemPage;
  return { supplier, acquisition, items: page.items };
};

const listAndSell = async (baseUrl: string, item: Item, soldPrice: number, stamp: string) => {
  expect((await apiRequest(baseUrl, 'PATCH', `/items/${item.id}`, { list_price: soldPrice, status: 'ready_to_list' })).status).toBe(200);
  const listing = await apiRequest(baseUrl, 'POST', `/items/${item.id}/listings`, {
    platform: 'other',
    price: soldPrice,
    url: `https://example.com/${stamp}/${item.id}`
  });
  expect(listing.status).toBe(200);
  expect(
    (await apiRequest(baseUrl, 'POST', `/listings/${(listing.json as Listing).id}/sold`, { sold_price: soldPrice })).status
  ).toBe(200);
};

describe('profit report API', () => {
  it('rolls sold profit, scrap losses, returns, and remaining cost up by item, acquisition, and supplier', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const lot = await seedLot(baseUrl, stamp, [
          { name: `Sold ${stamp}`, sku: `sold-${stamp}`, allocated_cost: 10 },
          { name: `Scrap ${stamp}`, sku: `scrap-${stamp}`, allocated_cost: 5 },
          { name: `Return ${stamp}`, sku: `return-${stamp}`, allocated_cost: 7 },
          { name: `Hold ${stamp}`, sku: `hold-${stamp}`, allocated_cost: 8 }
        ]);
        const sold = lot.items.find((item) => item.name === `Sold ${stamp}`);
        const scrap = lot.items.find((item) => item.name === `Scrap ${stamp}`);
        const returned = lot.items.find((item) => item.name === `Return ${stamp}`);
        expect(sold && scrap && returned).toBeTruthy();

        await listAndSell(baseUrl, sold!, 25, stamp);
        await listAndSell(baseUrl, returned!, 20, `${stamp}-return`);
        expect((await apiRequest(baseUrl, 'PATCH', `/items/${returned!.id}`, { status: 'returned' })).status).toBe(200);
        expect((await apiRequest(baseUrl, 'PATCH', `/items/${scrap!.id}`, { status: 'scrapped' })).status).toBe(200);

        const reportRes = await apiRequest(baseUrl, 'GET', '/reports/profit');
        expect(reportRes.status).toBe(200);
        const report = reportRes.json as ProfitReport;

        expect(report.summary).toMatchObject({
          revenue: 25,
          cost_of_goods_sold: 10,
          realized_profit: 15,
          scrap_losses: 5,
          net_profit: 10,
          remaining_inventory_cost: 15,
          incomplete_sale_count: 0
        });

        const soldRow = report.items.find((row) => row.id === sold!.id);
        const scrapRow = report.items.find((row) => row.id === scrap!.id);
        expect(soldRow).toMatchObject({
          supplier_name: lot.supplier,
          acquisition_id: lot.acquisition.id,
          sold_price: 25,
          allocated_cost: 10,
          profit: 15,
          status: 'sold'
        });
        expect(scrapRow).toMatchObject({ status: 'scrapped', profit: -5, sold_price: null });
        expect(report.items.some((row) => row.id === returned!.id)).toBe(false);

        const acquisition = report.acquisitions.find((row) => row.id === lot.acquisition.id);
        expect(acquisition).toMatchObject({
          supplier_name: lot.supplier,
          landed_cost: 30,
          revenue: 25,
          cost_of_goods_sold: 10,
          profit: 10,
          remaining_cost: 15,
          incomplete_sale_count: 0
        });

        const supplier = report.suppliers.find((row) => row.supplier_name === lot.supplier);
        expect(supplier).toMatchObject({
          acquisition_count: 1,
          spend: 30,
          revenue: 25,
          profit: 10,
          remaining_cost: 15
        });
      });
    });
  });

  it('omits incomplete sales from profit totals and counts them', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const lot = await seedLot(baseUrl, stamp, [
          { name: `Incomplete ${stamp}`, sku: `inc-${stamp}`, allocated_cost: 4 }
        ]);
        const item = lot.items[0];
        expect(item).toBeTruthy();
        await bindTenant(tx, getSuiteBusinessId());
        await tx.orm.public.Item.where({ id: item!.id }).update({ status: 'sold' });

        const report = (await apiRequest(baseUrl, 'GET', '/reports/profit')).json as ProfitReport;
        expect(report.summary.incomplete_sale_count).toBe(1);
        expect(report.summary.revenue).toBe(0);
        expect(report.summary.realized_profit).toBe(0);
        expect(report.items.find((row) => row.id === item!.id)).toMatchObject({
          status: 'sold',
          sold_price: null,
          profit: null
        });
      });
    });
  });

  it('filters realized sales by sold date and keeps remaining cost current', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async (tx) => {
        const lot = await seedLot(baseUrl, stamp, [
          { name: `Old ${stamp}`, sku: `old-${stamp}`, allocated_cost: 6 },
          { name: `New ${stamp}`, sku: `new-${stamp}`, allocated_cost: 6 },
          { name: `Open ${stamp}`, sku: `open-${stamp}`, allocated_cost: 6 }
        ]);
        const oldItem = lot.items.find((item) => item.name === `Old ${stamp}`);
        const newItem = lot.items.find((item) => item.name === `New ${stamp}`);
        expect(oldItem && newItem).toBeTruthy();
        await listAndSell(baseUrl, oldItem!, 12, `${stamp}-old`);
        await listAndSell(baseUrl, newItem!, 18, `${stamp}-new`);
        await bindTenant(tx, getSuiteBusinessId());
        await tx.orm.public.Item.where({ id: oldItem!.id }).update({ sold_at: new Date('2026-11-01T12:00:00.000Z') });
        await tx.orm.public.Item.where({ id: newItem!.id }).update({ sold_at: new Date('2026-12-10T12:00:00.000Z') });

        const report = (
          await apiRequest(baseUrl, 'GET', `/reports/profit${toQuery({ sold_from: '2026-12-01', sold_to: '2026-12-31' })}`)
        ).json as ProfitReport;
        expect(report.summary.revenue).toBe(18);
        expect(report.summary.remaining_inventory_cost).toBe(6);
        expect(report.items.some((row) => row.id === oldItem!.id)).toBe(false);
        expect(report.items.some((row) => row.id === newItem!.id)).toBe(true);
      });
    });
  });

  it('hides another business profit report', async () => {
    const stamp = uniqueStamp();
    const app = createTestApp();
    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        const lot = await seedLot(baseUrl, stamp, [
          { name: `Mine ${stamp}`, sku: `mine-${stamp}`, allocated_cost: 3 }
        ]);
        await listAndSell(baseUrl, lot.items[0]!, 9, stamp);

        const email = `other-${stamp}@example.com`;
        expect(
          (
            await apiRequest(
              baseUrl,
              'POST',
              '/users',
              { email, password: 'correct-horse', business_name: `Other ${stamp}` },
              { cookie: '' }
            )
          ).status
        ).toBe(201);
        const login = await apiRequest(baseUrl, 'POST', '/session', { email, password: 'correct-horse' }, { cookie: '' });
        const cookie = cookieHeader(login.headers.get('set-cookie'));
        const other = await apiRequest(baseUrl, 'GET', '/reports/profit', undefined, { cookie: cookie ?? '' });
        expect(other.status).toBe(200);
        const report = other.json as ProfitReport;
        expect(report.summary.revenue).toBe(0);
        expect(report.items).toHaveLength(0);
        expect(report.suppliers.some((row) => row.supplier_name === lot.supplier)).toBe(false);
      });
    });
  });
});
