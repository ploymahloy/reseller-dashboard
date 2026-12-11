import { describe, expect, it } from 'vitest';

import { uniqueStamp, withRollback } from '../helpers/db.js';
import { apiRequest, createTestApp, withTestServer } from '../helpers/http.js';

type Acquisition = {
  id: number;
  supplier_name: string;
  purchase_price: number;
  freight_cost: number;
  purchase_date: string;
  notes: string | null;
  manifest: string | null;
};

type AcquisitionPage = {
  page: number;
  page_size: number;
  total_items: number;
  acquisitions: Acquisition[];
  highest_purchase_price: number;
  highest_freight_cost: number;
};

describe('acquisition API', () => {
  it('creates acquisitions and pages/filters them over HTTP', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Acq ${stamp}`;
    const app = createTestApp();

    await withTestServer(app, async (baseUrl) => {
      await withRollback(async () => {
        expect((await apiRequest(baseUrl, 'POST', '/suppliers', { name: canonical })).status).toBe(201);

        const created = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: canonical.toLowerCase(),
          purchase_date: '2026-11-20T15:00:00.000Z',
          purchase_price: 10.1,
          freight_cost: 2.5,
          notes: 'probe',
          manifest: 'lot A qty 2'
        });
        expect(created.status).toBe(201);
        const acquisition = created.json as Acquisition;
        expect(acquisition.supplier_name).toBe(canonical);
        expect(acquisition.purchase_price).toBe(10.1);
        expect(acquisition.freight_cost).toBe(2.5);
        expect(acquisition.purchase_date).toBe('2026-11-20');
        expect(acquisition.notes).toBe('probe');
        expect(acquisition.manifest).toBe('lot A qty 2');

        const pricedRes = await apiRequest(baseUrl, 'POST', '/acquisitions', {
          supplier_name: canonical,
          purchase_date: '2026-11-21T15:00:00.000Z',
          purchase_price: 40,
          freight_cost: 0,
          notes: `page-${stamp}`
        });
        expect(pricedRes.status).toBe(201);
        const priced = pricedRes.json as Acquisition;
        const firstAcquisitionId = Math.min(acquisition.id, priced.id);
        const secondAcquisitionId = Math.max(acquisition.id, priced.id);

        const q = (params: string) => apiRequest(baseUrl, 'GET', `/acquisitions?supplier_name=${encodeURIComponent(canonical)}&${params}`);

        const firstPage = (await q('page=1&page_size=1')).json as AcquisitionPage;
        expect(firstPage.page).toBe(1);
        expect(firstPage.page_size).toBe(1);
        expect(firstPage.total_items).toBe(2);
        expect(firstPage.acquisitions).toHaveLength(1);
        expect(firstPage.acquisitions[0]?.id).toBe(firstAcquisitionId);

        const secondPage = (await q('page=2&page_size=1')).json as AcquisitionPage;
        expect(secondPage.page).toBe(2);
        expect(secondPage.acquisitions[0]?.id).toBe(secondAcquisitionId);

        const emptyPage = (await q('page=3&page_size=1')).json as AcquisitionPage;
        expect(emptyPage.acquisitions).toHaveLength(0);

        const defaulted = (await q('page_size=1')).json as AcquisitionPage;
        expect(defaulted.page).toBe(1);
        expect(defaulted.acquisitions[0]?.id).toBe(firstAcquisitionId);

        const cheap = (await q('purchase_price_max=10.1&page=1&page_size=1')).json as AcquisitionPage;
        expect(cheap.acquisitions).toHaveLength(1);
        expect(cheap.acquisitions[0]?.id).toBe(acquisition.id);
        expect(cheap.total_items).toBe(1);
        expect(cheap.highest_purchase_price).toBe(40);
        expect(cheap.highest_freight_cost).toBe(2.5);
      });
    });
  });
});
