import { deflateSync } from 'node:zlib';

import { createAcquisition } from '@/acquisition/acquisition.service.js';
import { withBusiness } from '@/auth/tenant.js';
import { appendUploadedImage } from '@/item/image.service.js';
import { updateItem } from '@/item/item.service.js';
import { createListing, endListing, markListingSold, updateListing } from '@/listing/listing.service.js';
import { db } from '@/prisma/db.js';
import { createSupplier } from '@/supplier/supplier.service.js';

import {
  allocatedLotCost,
  landedCost,
  SEED_LOTS,
  SEED_SUPPLIERS,
  type SeedItem,
  type SeedLot
} from './catalog.js';

export const DEFAULT_SEED_EMAIL = 'patrick.mahloy@gmail.com';

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    table[i] = crc >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Buffer) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const pngChunk = (type: string, data: Buffer) => {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, crc]);
};

const solidPng = (red: number, green: number, blue: number) => {
  const width = 32;
  const height = 32;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      row[1 + x * 3] = red;
      row[2 + x * 3] = green;
      row[3 + x * 3] = blue;
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
};

const PHOTO_COLORS: Array<[number, number, number]> = [
  [37, 99, 235],
  [5, 150, 105],
  [217, 119, 6],
  [190, 24, 93]
];

const assertCatalogCosts = () => {
  for (const lot of SEED_LOTS) {
    if (allocatedLotCost(lot) !== landedCost(lot)) {
      throw new Error(
        `Seed lot ${lot.supplier_name} ${lot.purchase_date} allocates ${allocatedLotCost(lot)} but landed cost is ${landedCost(lot)}.`
      );
    }
  }
};

export const findBusinessIdByEmail = async (email: string): Promise<number | null> =>
  db.transaction(async (tx) => {
    await tx.execute(tx.raw.sql`SELECT app_open_user(${email})`.affectedCount().build());
    const user = await tx.orm.public.User.where({ email }).first();
    return user?.business_id ?? null;
  });

export const businessHasInventory = async (businessId: number): Promise<boolean> =>
  withBusiness(businessId, async () => {
    const [supplier, acquisition, item] = await Promise.all([
      db.orm.public.Supplier.where({ business_id: businessId }).first(),
      db.orm.public.Acquisition.where({ business_id: businessId }).first(),
      db.orm.public.Item.where({ business_id: businessId }).first()
    ]);
    return supplier !== null || acquisition !== null || item !== null;
  });

const itemsForSku = async (businessId: number, acquisitionId: number, sku: string) =>
  withBusiness(businessId, async () => {
    const rows = await db.orm.public.Item.where({ business_id: businessId, acquisition_id: acquisitionId, sku }).all();
    return rows.sort((left, right) => left.id - right.id);
  });

const attachPhotos = async (businessId: number, itemId: number, count: number) => {
  for (let index = 0; index < count; index += 1) {
    const color = PHOTO_COLORS[index % PHOTO_COLORS.length]!;
    await appendUploadedImage(businessId, itemId, solidPng(color[0], color[1], color[2]));
  }
};

const createSpecListings = async (businessId: number, itemId: number, spec: SeedItem) => {
  const created = [];
  for (const listing of spec.listings ?? []) {
    const row = await createListing(businessId, {
      item_id: itemId,
      platform: listing.platform,
      price: listing.price,
      url: listing.url,
      status: listing.status,
      details: listing.details
    });
    if (listing.last_error) {
      await updateListing(businessId, row.id, { last_error: listing.last_error });
    }
    created.push(row);
  }
  return created;
};

const applySoldState = async (
  businessId: number,
  itemId: number,
  spec: SeedItem,
  listingIds: number[]
) => {
  if (spec.sold_price === undefined) throw new Error(`Seed item ${spec.sku} is missing sold_price.`);
  const soldListingId = listingIds[0];
  if (soldListingId === undefined) {
    await updateItem(businessId, itemId, { status: spec.status, sold_price: spec.sold_price });
  } else {
    await markListingSold(businessId, soldListingId, spec.sold_price);
    if (spec.status !== 'sold') {
      await updateItem(businessId, itemId, { status: spec.status, sold_price: spec.sold_price });
    }
  }
  if (spec.sold_at) {
    await withBusiness(businessId, async () => {
      await db.orm.public.Item.where({ id: itemId, business_id: businessId }).update({
        sold_at: new Date(spec.sold_at!)
      });
    });
  }
};

const applyItemSpec = async (businessId: number, itemId: number, spec: SeedItem) => {
  if (spec.list_price !== undefined) {
    await updateItem(businessId, itemId, { list_price: spec.list_price });
  }

  if (spec.status === 'inspecting' || spec.status === 'prep_required' || spec.status === 'ready_to_list' || spec.status === 'scrapped') {
    await updateItem(businessId, itemId, { status: spec.status });
    if (spec.listings?.length) await createSpecListings(businessId, itemId, spec);
    return;
  }

  if (spec.status === 'purchased') return;

  if (spec.list_price === undefined) throw new Error(`Seed item ${spec.sku} needs a list price.`);
  await updateItem(businessId, itemId, { status: 'ready_to_list', list_price: spec.list_price });

  if (spec.status === 'listed') {
    await createSpecListings(businessId, itemId, spec);
    if (spec.photos) await attachPhotos(businessId, itemId, spec.photos);
    return;
  }

  if (spec.status === 'unlisted') {
    const listings = spec.listings ?? [];
    for (const listing of listings) {
      const created = await createListing(businessId, {
        item_id: itemId,
        platform: listing.platform,
        price: listing.price,
        url: listing.url,
        status: 'active'
      });
      await endListing(businessId, created.id);
    }
    await updateItem(businessId, itemId, { status: 'unlisted' });
    return;
  }

  const created = await createSpecListings(
    businessId,
    itemId,
    {
      ...spec,
      listings: (spec.listings ?? []).map((listing) => ({
        ...listing,
        status: listing.status === 'end_pending' ? 'active' : listing.status === 'sold' ? 'active' : listing.status
      }))
    }
  );
  await applySoldState(
    businessId,
    itemId,
    spec,
    created.map((listing) => listing.id)
  );
};

const seedLot = async (businessId: number, lot: SeedLot) => {
  const acquisition = await createAcquisition(businessId, {
    supplier_name: lot.supplier_name,
    purchase_date: new Date(lot.purchase_date),
    purchase_price: lot.purchase_price,
    freight_cost: lot.freight_cost,
    manifest: lot.manifest ?? null,
    notes: lot.notes ?? null,
    items: lot.items.map((item) => ({
      name: item.name,
      sku: item.sku,
      condition: item.condition,
      quantity: item.quantity ?? 1,
      allocated_cost: item.allocated_cost,
      status: 'purchased'
    }))
  });

  for (const spec of lot.items) {
    const rows = await itemsForSku(businessId, acquisition.id, spec.sku);
    if (rows.length !== (spec.quantity ?? 1)) {
      throw new Error(`Expected ${spec.quantity ?? 1} seeded rows for SKU ${spec.sku}.`);
    }
    for (const row of rows) await applyItemSpec(businessId, row.id, spec);
  }
};

export const seedDemoInventory = async (businessId: number): Promise<void> => {
  assertCatalogCosts();
  await db.transaction(async (tx) => {
    await tx.execute(
      tx.raw.sql`SELECT set_config('app.business_id', ${String(businessId)}, true)`.affectedCount().build()
    );
    for (const name of SEED_SUPPLIERS) await createSupplier(businessId, { name });
    for (const lot of SEED_LOTS) await seedLot(businessId, lot);
  });
};

export const seedIfEmpty = async (businessId: number): Promise<'seeded' | 'skipped'> => {
  if (await businessHasInventory(businessId)) return 'skipped';
  await seedDemoInventory(businessId);
  return 'seeded';
};

export const seedEmailFromEnv = () => (process.env['SEED_EMAIL'] ?? DEFAULT_SEED_EMAIL).trim().toLowerCase();

export const runSeed = async (email = seedEmailFromEnv()): Promise<{ code: number; message: string }> => {
  const businessId = await findBusinessIdByEmail(email);
  if (businessId === null) {
    return {
      code: 1,
      message: `No account found for ${email}. Register that user, then run npm run db:seed again.`
    };
  }

  const result = await seedIfEmpty(businessId);
  if (result === 'skipped') {
    return {
      code: 0,
      message: `Skipped seeding ${email}: that business already has inventory.`
    };
  }

  return {
    code: 0,
    message: `Seeded demo inventory for ${email}.`
  };
};
