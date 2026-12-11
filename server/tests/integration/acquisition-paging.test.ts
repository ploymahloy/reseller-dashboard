import { describe, expect, it } from 'vitest';

import { createAcquisition, getAcquisitions } from '@/acquisition/acquisition.service.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import { uniqueStamp, withRollback } from '../helpers/db.js';

describe('acquisition paging', () => {
  it('creates acquisitions and pages/filters them', async () => {
    const stamp = uniqueStamp();
    const canonical = `Probe Acq ${stamp}`;

    await withRollback(async () => {
      await createSupplier({ name: canonical });

      const acquisition = await createAcquisition({
        supplier_name: canonical.toLowerCase(),
        purchase_date: new Date('2026-11-20T15:00:00.000Z'),
        purchase_price: 10.1,
        freight_cost: 2.5,
        notes: 'probe',
        manifest: 'lot A qty 2'
      });
      expect(acquisition.supplier_name).toBe(canonical);
      expect(acquisition.purchase_price).toBe(10.1);
      expect(acquisition.freight_cost).toBe(2.5);
      expect(acquisition.purchase_date).toBe('2026-11-20');
      expect(acquisition.notes).toBe('probe');
      expect(acquisition.manifest).toBe('lot A qty 2');

      const priced = await createAcquisition({
        supplier_name: canonical,
        purchase_date: new Date('2026-11-21T15:00:00.000Z'),
        purchase_price: 40,
        freight_cost: 0,
        notes: `page-${stamp}`
      });
      const firstAcquisitionId = Math.min(acquisition.id, priced.id);
      const secondAcquisitionId = Math.max(acquisition.id, priced.id);

      const firstAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 1, page_size: 1 });
      expect(firstAcquisitionPage.page).toBe(1);
      expect(firstAcquisitionPage.page_size).toBe(1);
      expect(firstAcquisitionPage.total_items).toBe(2);
      expect(firstAcquisitionPage.acquisitions).toHaveLength(1);
      expect(firstAcquisitionPage.acquisitions[0]?.id).toBe(firstAcquisitionId);

      const secondAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 2, page_size: 1 });
      expect(secondAcquisitionPage.page).toBe(2);
      expect(secondAcquisitionPage.page_size).toBe(1);
      expect(secondAcquisitionPage.total_items).toBe(2);
      expect(secondAcquisitionPage.acquisitions).toHaveLength(1);
      expect(secondAcquisitionPage.acquisitions[0]?.id).toBe(secondAcquisitionId);

      const emptyAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 3, page_size: 1 });
      expect(emptyAcquisitionPage.total_items).toBe(2);
      expect(emptyAcquisitionPage.acquisitions).toHaveLength(0);

      const defaultedAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page_size: 1 });
      expect(defaultedAcquisitionPage.page).toBe(1);
      expect(defaultedAcquisitionPage.acquisitions).toHaveLength(1);
      expect(defaultedAcquisitionPage.acquisitions[0]?.id).toBe(firstAcquisitionId);

      const cheapAcquisitionPage = await getAcquisitions({
        supplier_name: canonical,
        purchase_price_max: 10.1,
        page: 1,
        page_size: 1
      });
      expect(cheapAcquisitionPage.acquisitions).toHaveLength(1);
      expect(cheapAcquisitionPage.acquisitions[0]?.id).toBe(acquisition.id);
      expect(cheapAcquisitionPage.total_items).toBe(1);
      expect(cheapAcquisitionPage.highest_purchase_price).toBe(40);
      expect(cheapAcquisitionPage.highest_freight_cost).toBe(2.5);
    });
  });
});
