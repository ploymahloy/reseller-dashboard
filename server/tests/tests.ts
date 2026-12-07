import { SqlQueryError } from '@prisma/orm-family-sql/errors';

import { CreateAcquisitionRequest } from '@/acquisition/acquisition.schema.js';
import { createAcquisition, getAcquisitions } from '@/acquisition/acquisition.service.js';
import { LINE_TOTALS_EXCEED_LANDED_COST, LINE_TOTALS_LEAVE_A_SHORTFALL } from '@/item/allocate.js';
import { ItemListQuerySchema, UpdateItemRequestSchema } from '@/item/item.schema.js';
import {
  BatchItemUpdateError,
  expandItemLines,
  getItemQuantities,
  getItems,
  ListedWithoutPriceError,
  ListedWithoutUrlError,
  updateItem,
  updateItems
} from '@/item/item.service.js';
import { db, type Tx } from '@/prisma/db.js';
import {
  createSupplier,
  getSupplierName,
  isSupplierNotFoundError,
  listSupplierNames
} from '@/supplier/supplier.service.js';

class RollbackCheck extends Error {
  constructor() {
    super('rollback check');
  }
}

let errorCount = 0;

const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) return;
  const extra = detail === undefined ? '' : ` (${JSON.stringify(detail)})`;
  const message = `❌ ${name}${extra}`;
  spinner.clear();
  errorCount++;
  console.error(message);
};

const client = db as {
  orm: typeof db.orm;
  transaction: typeof db.transaction;
};
const realTransaction = client.transaction.bind(client);
const realOrm = client.orm;
let joined: Tx | null = null;

client.transaction = (async (fn, options) => {
  if (joined) return fn(joined);
  return realTransaction(async (tx) => {
    joined = tx;
    client.orm = tx.orm;
    try {
      return await fn(tx);
    } finally {
      joined = null;
      client.orm = realOrm;
    }
  }, options);
}) as typeof db.transaction;

const stamp = Date.now().toString(36);
const canonical = `Probe Mixed ${stamp}`;
const wild = `100%_off_${stamp}`;
const decoy = `100ZZZ_off_${stamp}`;
const skuA = `sku-a-${stamp}`;
const skuB = `sku-b-${stamp}`;
const skuFragment = `a-${stamp}`;
const skuBulk = `sku-bulk-${stamp}`;
const skuBulkFail = `sku-bulk-fail-${stamp}`;

const sameUtcDay = (left: Date, right: Date) =>
  left.getUTCFullYear() === right.getUTCFullYear() &&
  left.getUTCMonth() === right.getUTCMonth() &&
  left.getUTCDate() === right.getUTCDate();

const beforeNames = await listSupplierNames();
const beforeItems = (await getItems()).items;

const startSpinner = (text: string) => {
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;

  // Hide cursor
  process.stdout.write('\x1B[?25l');

  const timer = setInterval(() => {
    process.stdout.write(`\r${frames[i]} ${text}`);
    i = (i + 1) % frames.length;
  }, 80);


  const clear = () => {
    clearInterval(timer);
    // Clear line (\x1B[2K), return to start (\r), and show cursor (\x1B[?25h)
    process.stdout.write('\r\x1B[2K\x1B[?25h');
  };

  return {
    clear, stop(finalText?: string) {
      clearInterval(timer);
      process.stdout.write(`\r\x1B[2K${finalText ? `${finalText}\n` : ''}\x1B[?25h`);
    }
  };
};

const spinner = startSpinner('Running tests...');

try {
  await db.transaction(async (tx) => {
    const created = await createSupplier({ name: canonical });
    check('createSupplier returns the stored name', created.name === canonical);
    check(
      'createSupplier returns timestamps',
      created.created_at instanceof Date && created.updated_at instanceof Date
    );

    const resolved = await getSupplierName(tx, canonical.toLowerCase());
    check('getSupplierName matches case-insensitively', resolved === canonical);

    const wildRow = await createSupplier({ name: wild });
    await createSupplier({ name: decoy });
    const wildResolved = await getSupplierName(tx, wild.toUpperCase());
    check('getSupplierName treats % and _ as literal characters', wildResolved === wildRow.name, wildResolved);

    let missing = false;
    try {
      await getSupplierName(tx, `missing-${stamp}`);
    } catch (error) {
      missing = isSupplierNotFoundError(error);
    }
    check('a missing supplier raises the not-found error', missing);

    const names = await listSupplierNames();
    check(
      'listSupplierNames sees the uncommitted suppliers',
      [canonical, wild, decoy].every((name) => names.includes(name))
    );

    const createdAcquisition = await createAcquisition({
      supplier_name: canonical.toLowerCase(),
      purchase_date: new Date('2026-11-20T15:00:00.000Z'),
      purchase_price: 10.1,
      freight_cost: 2.5,
      notes: 'probe',
      manifest: [{ lot: 'A', qty: 2, skip: undefined }]
    });
    const acquisition = createdAcquisition;
    check('createAcquisition stores the canonical supplier name', acquisition.supplier_name === canonical);
    check(
      'createAcquisition returns money as numbers',
      acquisition.purchase_price === 10.1 && acquisition.freight_cost === 2.5,
      { purchase_price: acquisition.purchase_price, freight_cost: acquisition.freight_cost }
    );
    check('createAcquisition stores the UTC purchase date', acquisition.purchase_date === '2026-11-20', acquisition.purchase_date);
    check('createAcquisition keeps the note', acquisition.notes === 'probe');
    const manifest = acquisition.manifest;
    check(
      'createAcquisition stores the manifest without undefined cells',
      Array.isArray(manifest) && manifest.length === 1 && manifest[0]?.lot === 'A' && manifest[0]?.qty === 2 && !('skip' in manifest[0]),
      manifest
    );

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
    check(
      'getAcquisitions returns the first page',
      firstAcquisitionPage.page === 1 &&
      firstAcquisitionPage.page_size === 1 &&
      firstAcquisitionPage.total_items === 2 &&
      firstAcquisitionPage.acquisitions.length === 1 &&
      firstAcquisitionPage.acquisitions[0]?.id === firstAcquisitionId,
      firstAcquisitionPage
    );
    const secondAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 2, page_size: 1 });
    check(
      'getAcquisitions returns the second page',
      secondAcquisitionPage.page === 2 &&
      secondAcquisitionPage.page_size === 1 &&
      secondAcquisitionPage.total_items === 2 &&
      secondAcquisitionPage.acquisitions.length === 1 &&
      secondAcquisitionPage.acquisitions[0]?.id === secondAcquisitionId,
      secondAcquisitionPage
    );
    const emptyAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page: 3, page_size: 1 });
    check(
      'getAcquisitions returns an empty page past the end',
      emptyAcquisitionPage.total_items === 2 && emptyAcquisitionPage.acquisitions.length === 0,
      emptyAcquisitionPage
    );
    const defaultedAcquisitionPage = await getAcquisitions({ supplier_name: canonical, page_size: 1 });
    check(
      'getAcquisitions defaults to the first page',
      defaultedAcquisitionPage.page === 1 &&
      defaultedAcquisitionPage.acquisitions.length === 1 &&
      defaultedAcquisitionPage.acquisitions[0]?.id === firstAcquisitionId,
      defaultedAcquisitionPage
    );
    const cheapAcquisitionPage = await getAcquisitions({
      supplier_name: canonical,
      purchase_price_max: 10.1,
      page: 1,
      page_size: 1
    });
    check(
      'getAcquisitions reports the highest prices across every page',
      cheapAcquisitionPage.acquisitions.length === 1 &&
      cheapAcquisitionPage.acquisitions[0]?.id === acquisition.id &&
      cheapAcquisitionPage.total_items === 1 &&
      cheapAcquisitionPage.highest_purchase_price === 40 &&
      cheapAcquisitionPage.highest_freight_cost === 2.5,
      cheapAcquisitionPage
    );

    await tx.orm.public.Item.create({
      acquisition_id: acquisition.id,
      name: 'Widget',
      sku: skuA,
      condition: 'used_good',
      allocated_cost: '12.50',
      status: 'purchased'
    });

    await tx.orm.public.Item.create({
      acquisition_id: acquisition.id,
      name: 'Gadget',
      sku: skuB,
      condition: 'new',
      allocated_cost: '0.00',
      status: 'listed'
    });

    const listed = (await getItems()).items;
    const listedA = listed.find((item) => item.sku === skuA);
    const listedB = listed.find((item) => item.sku === skuB);
    check(
      'getItems returns the new items parsed',
      listedA?.allocated_cost === 12.5 &&
      listedA.list_price === null &&
      listedA.listing_url === '' &&
      listedA.condition === 'used_good' &&
      listedA.acquisition_id === acquisition.id &&
      listedB?.status === 'listed' &&
      listedB.allocated_cost === 0 &&
      listedB.list_price === null &&
      listedB.listing_url === ''
    );
    if (!listedA || !listedB) throw new Error('probe items missing');

    const byId = (await getItems({ id: listedA.id })).items;
    check('getItems filters by id', byId.length === 1 && byId[0]?.sku === skuA, byId.map((item) => item.id));

    const byAcquisition = (await getItems({ acquisition_id: acquisition.id })).items;
    check(
      'getItems filters by acquisition_id',
      byAcquisition.length === 2 &&
      byAcquisition.every((item) => item.acquisition_id === acquisition.id) &&
      byAcquisition.some((item) => item.sku === skuA) &&
      byAcquisition.some((item) => item.sku === skuB),
      byAcquisition.map((item) => item.sku)
    );

    const byName = (await getItems({ name: 'wid' })).items;
    check(
      'getItems filters by name',
      byName.some((item) => item.sku === skuA) &&
      !byName.some((item) => item.sku === skuB) &&
      byName.every((item) => item.name.toLowerCase().includes('wid')),
      byName.map((item) => item.sku)
    );

    const bySku = (await getItems({ sku: skuFragment })).items;
    check(
      'getItems filters by sku',
      bySku.some((item) => item.sku === skuA) &&
      !bySku.some((item) => item.sku === skuB) &&
      bySku.every((item) => item.sku.includes(skuFragment)),
      bySku.map((item) => item.sku)
    );

    const byCondition = (await getItems({ condition: 'used_good' })).items;
    check(
      'getItems filters by condition',
      byCondition.some((item) => item.sku === skuA) &&
      !byCondition.some((item) => item.sku === skuB) &&
      byCondition.every((item) => item.condition === 'used_good'),
      byCondition.map((item) => item.sku)
    );

    const byCost = (await getItems({ allocated_cost: 12.5 })).items;
    check(
      'getItems filters by allocated_cost',
      byCost.some((item) => item.sku === skuA) &&
      !byCost.some((item) => item.sku === skuB) &&
      byCost.every((item) => item.allocated_cost >= 12.5),
      byCost.map((item) => item.allocated_cost)
    );

    const byCostRange = (await getItems({ allocated_cost: 0, allocated_cost_max: 0 })).items;
    check(
      'getItems filters allocated_cost through the maximum',
      byCostRange.some((item) => item.sku === skuB) &&
      !byCostRange.some((item) => item.sku === skuA) &&
      byCostRange.every((item) => item.allocated_cost <= 0),
      byCostRange.map((item) => item.allocated_cost)
    );

    const byStatus = (await getItems({ status: 'purchased' })).items;
    check(
      'getItems filters by status',
      byStatus.some((item) => item.sku === skuA) &&
      !byStatus.some((item) => item.sku === skuB) &&
      byStatus.every((item) => item.status === 'purchased'),
      byStatus.map((item) => item.sku)
    );

    const byCreated = (await getItems({ created_at: listedA.created_at })).items;
    check(
      'getItems filters by created_at',
      byCreated.some((item) => item.sku === skuA) &&
      byCreated.some((item) => item.sku === skuB) &&
      byCreated.every((item) => sameUtcDay(item.created_at, listedA.created_at)),
      byCreated.map((item) => item.created_at)
    );

    const byUpdated = (await getItems({ updated_at: listedA.updated_at })).items;
    check(
      'getItems filters by updated_at',
      byUpdated.some((item) => item.sku === skuA) &&
      byUpdated.some((item) => item.sku === skuB) &&
      byUpdated.every((item) => sameUtcDay(item.updated_at, listedA.updated_at)),
      byUpdated.map((item) => item.updated_at)
    );

    const firstId = Math.min(listedA.id, listedB.id);
    const secondId = Math.max(listedA.id, listedB.id);
    const firstPage = await getItems({ acquisition_id: acquisition.id, page: 1, page_size: 1 });
    check(
      'getItems returns the first page',
      firstPage.page === 1 &&
      firstPage.page_size === 1 &&
      firstPage.total_items === 2 &&
      firstPage.items.length === 1 &&
      firstPage.items[0]?.id === firstId,
      firstPage
    );
    const secondPage = await getItems({ acquisition_id: acquisition.id, page: 2, page_size: 1 });
    check(
      'getItems returns the second page',
      secondPage.page === 2 &&
      secondPage.page_size === 1 &&
      secondPage.total_items === 2 &&
      secondPage.items.length === 1 &&
      secondPage.items[0]?.id === secondId,
      secondPage
    );
    const emptyPage = await getItems({ acquisition_id: acquisition.id, page: 3, page_size: 1 });
    check(
      'getItems returns an empty page past the end',
      emptyPage.total_items === 2 && emptyPage.items.length === 0,
      emptyPage
    );
    const defaultedPage = await getItems({ acquisition_id: acquisition.id, page_size: 1 });
    check(
      'getItems defaults to the first page',
      defaultedPage.page === 1 && defaultedPage.items.length === 1 && defaultedPage.items[0]?.id === firstId,
      defaultedPage
    );

    const parsedSort = ItemListQuerySchema.safeParse({
      acquisition_id: String(acquisition.id),
      sort: 'allocated_cost',
      order: 'desc',
      page: '1',
      page_size: '1'
    });
    check(
      'ItemListQuerySchema accepts allocated_cost and created_at sort params',
      parsedSort.success &&
      parsedSort.data.sort === 'allocated_cost' &&
      parsedSort.data.order === 'desc' &&
      ItemListQuerySchema.safeParse({ sort: 'created_at', order: 'asc' }).success &&
      !ItemListQuerySchema.safeParse({ order: 'sideways' }).success
    );

    const parsedCost = ItemListQuerySchema.safeParse({ allocated_cost: '0', allocated_cost_max: '12.50' });
    check(
      'ItemListQuerySchema reads an allocated cost range',
      parsedCost.success &&
      parsedCost.data.allocated_cost === 0 &&
      parsedCost.data.allocated_cost_max === 12.5 &&
      !ItemListQuerySchema.safeParse({ allocated_cost: '0,100' }).success
    );

    const parsedUpdate = UpdateItemRequestSchema.parse({ condition: 'new', allocated_cost: '4.5' });
    check(
      'UpdateItemRequestSchema reads query values without defaulting status',
      parsedUpdate.condition === 'new' &&
      parsedUpdate.allocated_cost === 4.5 &&
      parsedUpdate.status === undefined &&
      UpdateItemRequestSchema.parse({}).status === undefined &&
      UpdateItemRequestSchema.parse({}).list_price === undefined,
      parsedUpdate
    );

    const parsedListPrice = UpdateItemRequestSchema.safeParse({ list_price: '9.50' });
    const explicitNullPrice = UpdateItemRequestSchema.safeParse({ list_price: null });
    check(
      'UpdateItemRequestSchema reads a list price and rejects a negative one',
      parsedListPrice.success &&
      parsedListPrice.data.list_price === 9.5 &&
      parsedListPrice.data.status === undefined &&
      explicitNullPrice.success &&
      explicitNullPrice.data.list_price === null &&
      !UpdateItemRequestSchema.safeParse({ list_price: '-1' }).success &&
      !UpdateItemRequestSchema.safeParse({ list_price: -1 }).success
    );
    const parsedListPriceRange = ItemListQuerySchema.safeParse({ list_price: '0', list_price_max: '20' });
    check(
      'ItemListQuerySchema reads a list price range',
      parsedListPriceRange.success &&
      parsedListPriceRange.data.list_price === 0 &&
      parsedListPriceRange.data.list_price_max === 20 &&
      ItemListQuerySchema.safeParse({ sort: 'list_price', order: 'asc' }).success
    );
    const parsedListingUrl = UpdateItemRequestSchema.safeParse({ listing_url: ' https://shop.example/a ' });
    check(
      'UpdateItemRequestSchema reads a listing URL and rejects a null or invalid one',
      parsedListingUrl.success &&
      parsedListingUrl.data.listing_url === 'https://shop.example/a' &&
      UpdateItemRequestSchema.parse({}).listing_url === undefined &&
      !UpdateItemRequestSchema.safeParse({ listing_url: null }).success &&
      !UpdateItemRequestSchema.safeParse({ listing_url: 'not a url' }).success &&
      !UpdateItemRequestSchema.safeParse({ listing_url: 'ftp://shop.example/a' }).success
    );

    const byCostAsc = (await getItems({ acquisition_id: acquisition.id, sort: 'allocated_cost', order: 'asc' })).items;
    check(
      'getItems sorts allocated_cost ascending',
      byCostAsc.length === 2 && byCostAsc[0]?.sku === skuB && byCostAsc[1]?.sku === skuA,
      byCostAsc.map((item) => ({ sku: item.sku, allocated_cost: item.allocated_cost }))
    );
    const byCostDesc = (await getItems({ acquisition_id: acquisition.id, sort: 'allocated_cost', order: 'desc' })).items;
    check(
      'getItems sorts allocated_cost descending',
      byCostDesc.length === 2 && byCostDesc[0]?.sku === skuA && byCostDesc[1]?.sku === skuB,
      byCostDesc.map((item) => ({ sku: item.sku, allocated_cost: item.allocated_cost }))
    );
    const costPage = await getItems({
      acquisition_id: acquisition.id,
      sort: 'allocated_cost',
      order: 'desc',
      page: 1,
      page_size: 1
    });
    check(
      'getItems pages after the allocated_cost sort',
      costPage.total_items === 2 && costPage.items.length === 1 && costPage.items[0]?.sku === skuA,
      costPage
    );
    const cheapPage = await getItems({
      acquisition_id: acquisition.id,
      sort: 'allocated_cost',
      order: 'asc',
      page: 1,
      page_size: 1
    });
    check(
      'getItems reports the highest allocated cost across every page',
      cheapPage.items[0]?.sku === skuB &&
      cheapPage.items[0]?.allocated_cost === 0 &&
      cheapPage.highest_allocated_cost === 12.5 &&
      cheapPage.highest_list_price === 0 &&
      cheapPage.total_items === 2,
      cheapPage
    );
    check(
      'getItems reports statuses and conditions across every page',
      cheapPage.items.length === 1 &&
      cheapPage.available_statuses.length === 2 &&
      cheapPage.available_statuses.includes('purchased') &&
      cheapPage.available_statuses.includes('listed') &&
      cheapPage.available_conditions.length === 2 &&
      cheapPage.available_conditions.includes('used_good') &&
      cheapPage.available_conditions.includes('new'),
      { statuses: cheapPage.available_statuses, conditions: cheapPage.available_conditions }
    );
    const namedOptions = await getItems({ acquisition_id: acquisition.id, name: 'Widget' });
    check(
      'available statuses and conditions follow the other filters',
      namedOptions.items.length === 1 &&
      namedOptions.items[0]?.sku === skuA &&
      namedOptions.available_statuses.length === 1 &&
      namedOptions.available_statuses[0] === 'purchased' &&
      namedOptions.available_conditions.length === 1 &&
      namedOptions.available_conditions[0] === 'used_good',
      { statuses: namedOptions.available_statuses, conditions: namedOptions.available_conditions }
    );
    const cappedCost = await getItems({
      acquisition_id: acquisition.id,
      allocated_cost_max: 0,
      page: 1,
      page_size: 1
    });
    check(
      'highest allocated cost stays above the cost filter',
      cappedCost.items.every((item) => item.allocated_cost <= 0) &&
      cappedCost.highest_allocated_cost === 12.5,
      cappedCost
    );

    const earlier = new Date('2020-01-01T00:00:00.000Z');
    const moved = await tx.orm.public.Item.where((item) => item.id.eq(listedA.id)).update({ created_at: earlier });
    check('probe item created_at can be moved', moved?.id === listedA.id && moved.created_at.getTime() === earlier.getTime());

    const byCreatedAsc = (await getItems({ acquisition_id: acquisition.id, sort: 'created_at' })).items;
    check(
      'getItems sorts created_at ascending, defaulting a missing order to asc',
      byCreatedAsc.length === 2 && byCreatedAsc[0]?.id === listedA.id && byCreatedAsc[1]?.id === listedB.id,
      byCreatedAsc.map((item) => ({ id: item.id, created_at: item.created_at }))
    );
    const byCreatedDesc = (await getItems({ acquisition_id: acquisition.id, sort: 'created_at', order: 'desc' })).items;
    check(
      'getItems sorts created_at descending',
      byCreatedDesc.length === 2 && byCreatedDesc[0]?.id === listedB.id && byCreatedDesc[1]?.id === listedA.id,
      byCreatedDesc.map((item) => ({ id: item.id, created_at: item.created_at }))
    );

    await tx.orm.public.Item.create({
      acquisition_id: acquisition.id,
      name: 'Widget',
      sku: skuA,
      condition: 'used_good',
      allocated_cost: '1.00',
      status: 'purchased'
    });
    const quantities = (await getItemQuantities()).filter((row) => row.sku === skuA || row.sku === skuB);
    check(
      'getItemQuantities returns a name, sku, and quantity for each sku',
      quantities.length === 2 &&
      quantities[0]?.name === 'Widget' &&
      quantities[0].sku === skuA &&
      quantities[0].quantity === 2 &&
      quantities[1]?.name === 'Gadget' &&
      quantities[1].sku === skuB &&
      quantities[1].quantity === 1,
      quantities
    );

    const probeQuantities = async (
      sortOnColumn: 'name' | 'sku' | 'quantity',
      order: 'asc' | 'desc'
    ) => (await getItemQuantities(sortOnColumn, order)).filter((row) => row.sku === skuA || row.sku === skuB);

    const byNameAsc = await probeQuantities('name', 'asc');
    check(
      'getItemQuantities sorts name ascending',
      byNameAsc.length === 2 && byNameAsc[0]?.name === 'Gadget' && byNameAsc[1]?.name === 'Widget',
      byNameAsc
    );
    const byNameDesc = await probeQuantities('name', 'desc');
    check(
      'getItemQuantities sorts name descending',
      byNameDesc.length === 2 && byNameDesc[0]?.name === 'Widget' && byNameDesc[1]?.name === 'Gadget',
      byNameDesc
    );
    const bySkuAsc = await probeQuantities('sku', 'asc');
    check(
      'getItemQuantities sorts sku ascending',
      bySkuAsc.length === 2 && bySkuAsc[0]?.sku === skuA && bySkuAsc[1]?.sku === skuB,
      bySkuAsc
    );
    const bySkuDesc = await probeQuantities('sku', 'desc');
    check(
      'getItemQuantities sorts sku descending',
      bySkuDesc.length === 2 && bySkuDesc[0]?.sku === skuB && bySkuDesc[1]?.sku === skuA,
      bySkuDesc
    );
    const byQuantityAsc = await probeQuantities('quantity', 'asc');
    check(
      'getItemQuantities sorts quantity ascending',
      byQuantityAsc.length === 2 && byQuantityAsc[0]?.quantity === 1 && byQuantityAsc[1]?.quantity === 2,
      byQuantityAsc
    );
    const byQuantityDesc = await probeQuantities('quantity', 'desc');
    check(
      'getItemQuantities sorts quantity descending',
      byQuantityDesc.length === 2 && byQuantityDesc[0]?.quantity === 2 && byQuantityDesc[1]?.quantity === 1,
      byQuantityDesc
    );

    const statusOnly = await updateItem(listedA.id, { status: 'inspecting' });
    check(
      'updateItem changes status without clearing allocated_cost',
      statusOnly.id === listedA.id && statusOnly.status === 'inspecting' && statusOnly.allocated_cost === 12.5,
      statusOnly
    );
    const repriced = await updateItem(listedA.id, { allocated_cost: 4 });
    check(
      'updateItem returns allocated_cost as a number',
      repriced.allocated_cost === 4 && repriced.status === 'inspecting' && repriced.list_price === null,
      repriced
    );

    let missingPriceFailed = false;
    try {
      await updateItem(listedA.id, { status: 'listed' });
    } catch (error) {
      missingPriceFailed = error instanceof ListedWithoutPriceError;
    }
    check('updateItem refuses to list an item with no price', missingPriceFailed);

    let missingUrlFailed = false;
    try {
      await updateItem(listedA.id, { status: 'listed', list_price: 20 });
    } catch (error) {
      missingUrlFailed = error instanceof ListedWithoutUrlError;
    }
    check('updateItem refuses to list an item with no listing URL', missingUrlFailed);

    const listedWithPrice = await updateItem(listedA.id, {
      status: 'listed',
      list_price: 20,
      listing_url: 'https://shop.example/a'
    });
    check(
      'updateItem lists an item when a price and URL are set',
      listedWithPrice.status === 'listed' &&
      listedWithPrice.list_price === 20 &&
      listedWithPrice.listing_url === 'https://shop.example/a' &&
      listedWithPrice.allocated_cost === 4,
      listedWithPrice
    );
    const pricedOnly = await updateItem(listedB.id, { list_price: 9.5, listing_url: 'https://shop.example/b' });
    check(
      'updateItem sets list_price and listing_url without clearing allocated_cost or status',
      pricedOnly.id === listedB.id &&
      pricedOnly.list_price === 9.5 &&
      pricedOnly.listing_url === 'https://shop.example/b' &&
      pricedOnly.allocated_cost === 0 &&
      pricedOnly.status === 'listed',
      pricedOnly
    );
    const takenDown = await updateItem(listedA.id, { status: 'ready_to_list' });
    check(
      'updateItem keeps list_price and listing_url when an item is taken down',
      takenDown.status === 'ready_to_list' &&
      takenDown.list_price === 20 &&
      takenDown.listing_url === 'https://shop.example/a' &&
      takenDown.allocated_cost === 4,
      takenDown
    );

    const batchUpdated = await updateItems([
      { id: listedA.id, name: 'Batch Widget', status: 'inspecting' },
      { id: listedB.id, condition: 'like_new', allocated_cost: 1.25 }
    ]);
    check(
      'updateItems updates multiple items',
      batchUpdated.length === 2 &&
      batchUpdated[0]?.id === listedA.id &&
      batchUpdated[0]?.name === 'Batch Widget' &&
      batchUpdated[0]?.status === 'inspecting' &&
      batchUpdated[0]?.list_price === 20 &&
      batchUpdated[1]?.id === listedB.id &&
      batchUpdated[1]?.condition === 'like_new' &&
      batchUpdated[1]?.allocated_cost === 1.25 &&
      batchUpdated[1]?.list_price === 9.5,
      batchUpdated
    );

    let batchMissingUrlFailed = false;
    try {
      await updateItems([
        { id: listedA.id, name: 'Should Not Matter' },
        { id: listedB.id, status: 'listed', list_price: 15, listing_url: '' }
      ]);
    } catch (error) {
      batchMissingUrlFailed =
        error instanceof BatchItemUpdateError &&
        error.id === listedB.id &&
        error.cause instanceof ListedWithoutUrlError;
    }
    check('updateItems refuses to list an item with no listing URL', batchMissingUrlFailed);

    const byUrl = (await getItems({ acquisition_id: acquisition.id, listing_url: 'shop.example', sort: 'listing_url', order: 'asc' })).items;
    check(
      'getItems filters and sorts by listing_url',
      byUrl.length === 2 && byUrl[0]?.listing_url === 'https://shop.example/a' && byUrl[1]?.listing_url === 'https://shop.example/b',
      byUrl.map((item) => item.listing_url)
    );

    const byPriceAsc = (await getItems({ acquisition_id: acquisition.id, list_price: 0, sort: 'list_price', order: 'asc' })).items;
    check(
      'getItems sorts list_price ascending',
      byPriceAsc.length === 2 && byPriceAsc[0]?.sku === skuB && byPriceAsc[1]?.sku === skuA,
      byPriceAsc.map((item) => ({ sku: item.sku, list_price: item.list_price }))
    );
    const byPriceDesc = (await getItems({ acquisition_id: acquisition.id, list_price: 0, sort: 'list_price', order: 'desc' })).items;
    check(
      'getItems sorts list_price descending',
      byPriceDesc.length === 2 && byPriceDesc[0]?.sku === skuA && byPriceDesc[1]?.sku === skuB,
      byPriceDesc.map((item) => ({ sku: item.sku, list_price: item.list_price }))
    );
    const pricedPage = await getItems({
      acquisition_id: acquisition.id,
      list_price_max: 10,
      page: 1,
      page_size: 1
    });
    check(
      'getItems filters by list_price and reports the highest price above the filter',
      pricedPage.items.length === 1 &&
      pricedPage.items[0]?.sku === skuB &&
      pricedPage.items[0]?.list_price === 9.5 &&
      pricedPage.highest_list_price === 20 &&
      pricedPage.total_items === 1,
      pricedPage
    );

    await tx.execute(tx.raw.sql`SAVEPOINT negative_list_price`.affectedCount().build());
    try {
      await updateItem(listedB.id, { list_price: -1 });
      throw new Error('negative list price update succeeded');
    } catch (error) {
      if (error instanceof Error && error.message === 'negative list price update succeeded') throw error;
      check('a negative list price is a check violation', SqlQueryError.is(error) && error.sqlState === '23514', error);
      await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT negative_list_price`.affectedCount().build());
    }

    await tx.execute(tx.raw.sql`SAVEPOINT supplier_duplicate`.affectedCount().build());
    try {
      await createSupplier({ name: canonical.toUpperCase() });
      throw new Error('duplicate supplier insert succeeded');
    } catch (error) {
      if (error instanceof Error && error.message === 'duplicate supplier insert succeeded') throw error;
      check('a duplicate supplier name is a unique violation', SqlQueryError.is(error) && error.sqlState === '23505', error);
      await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT supplier_duplicate`.affectedCount().build());
    }

    const namesAfterDuplicate = await listSupplierNames();
    check(
      'the duplicate insert did not keep a second supplier',
      namesAfterDuplicate.filter((name) => name.toLowerCase() === canonical.toLowerCase()).length === 1
    );

    const lineBase = { name: 'Kirkland Peanuts', condition: 'new' as const, status: 'purchased' as const };

    const single = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 1, allocated_cost: 12.34 }], 7);
    check(
      'expandItemLines keeps a quantity-1 line as one row',
      single.length === 1 && single[0]?.allocated_cost === 12.34 && single[0].acquisition_id === 7,
      single
    );

    const thirds = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 3, allocated_cost: 10 }], 7);
    check(
      'expandItemLines spreads leftover cents over the first rows',
      thirds.map((row) => row.allocated_cost).join() === '3.34,3.33,3.33',
      thirds
    );

    const tubs = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 15, allocated_cost: 37.45 }], 7);
    const tubCents = tubs.reduce((total, row) => total + Math.round(row.allocated_cost * 100), 0);
    check('expandItemLines expands a quantity-15 line into 15 rows', tubs.length === 15, tubs.length);
    check('expandItemLines rows sum exactly to the line total', tubCents === 3745, tubCents);
    check(
      'expandItemLines rows stay within one cent of each other',
      Math.max(...tubs.map((row) => row.allocated_cost)) - Math.min(...tubs.map((row) => row.allocated_cost)) < 0.011
    );

    const free = expandItemLines([{ ...lineBase, sku: skuBulk, quantity: 4, allocated_cost: 0 }], 7);
    check('expandItemLines supports a zero-cost line', free.length === 4 && free.every((row) => row.allocated_cost === 0), free);

    const bulkRequest = {
      supplier_name: canonical,
      purchase_date: new Date('2026-11-21T15:00:00.000Z'),
      purchase_price: 40,
      notes: `bulk-${stamp}`
    };

    const bulk = await createAcquisition({
      ...bulkRequest,
      items: [
        { ...lineBase, sku: skuBulk, quantity: 15, allocated_cost: 37.45 },
        { name: 'Paper Towels', sku: `${skuBulk}-pt`, condition: 'new', status: 'purchased', quantity: 1, allocated_cost: 2.55 }
      ]
    });
    const bulkPeanuts = bulk.items.filter((item) => item.sku === skuBulk);
    check('createAcquisition returns every expanded item', bulk.items.length === 16 && bulkPeanuts.length === 15, bulk.items.length);
    check(
      'createAcquisition links the items to the new acquisition',
      bulk.items.every((item) => item.acquisition_id === bulk.id && item.status === 'purchased')
    );
    check(
      'createAcquisition stores item costs that sum to the line total',
      Math.round(bulkPeanuts.reduce((total, item) => total + item.allocated_cost, 0) * 100) === 3745,
      bulkPeanuts.map((item) => item.allocated_cost)
    );
    const peanutQuantity = (await getItemQuantities()).find((row) => row.sku === skuBulk);
    check('getItemQuantities counts the expanded rows as the quantity', peanutQuantity?.quantity === 15, peanutQuantity);

    const noItems = await createAcquisition({ ...bulkRequest, notes: `bulk-none-${stamp}` });
    check('createAcquisition without items returns an empty items list', noItems.items.length === 0, noItems.items);

    const overCap = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      items: [
        { ...lineBase, sku: skuBulk, quantity: 300, allocated_cost: 1 },
        { ...lineBase, sku: skuBulk, quantity: 201, allocated_cost: 1 }
      ]
    });
    check('a total quantity over the cap fails validation', !overCap.success);
    const atCap = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      items: [{ ...lineBase, sku: skuBulk, quantity: 500, allocated_cost: 40 }]
    });
    check('a total quantity at the cap passes validation', atCap.success);
    const defaultQuantity = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      items: [{ ...lineBase, sku: skuBulk, allocated_cost: 40 }]
    });
    check(
      'a line without a quantity defaults to 1',
      defaultQuantity.success && defaultQuantity.data.items?.[0]?.quantity === 1
    );

    const failingNote = `bulk-fail-${stamp}`;
    await tx.execute(tx.raw.sql`SAVEPOINT acquisition_items_failure`.affectedCount().build());
    try {
      await createAcquisition({
        ...bulkRequest,
        purchase_price: 4,
        notes: failingNote,
        items: [
          { ...lineBase, sku: skuBulkFail, quantity: 2, allocated_cost: 5 },
          { ...lineBase, sku: skuBulkFail, quantity: 1, allocated_cost: -1 }
        ]
      });
      throw new Error('negative item cost insert succeeded');
    } catch (error) {
      if (error instanceof Error && error.message === 'negative item cost insert succeeded') throw error;
      check('a failing item raises a check violation', SqlQueryError.is(error) && error.sqlState === '23514', error);
      await tx.execute(tx.raw.sql`ROLLBACK TO SAVEPOINT acquisition_items_failure`.affectedCount().build());
    }
    const afterFailure = await getAcquisitions();
    check('a failing item leaves no acquisition behind', !afterFailure.acquisitions.some((row) => row.notes === failingNote));
    const failedQuantity = (await getItemQuantities()).find((row) => row.sku === skuBulkFail);
    check('a failing item leaves no earlier items behind', failedQuantity === undefined, failedQuantity);

    const even = await createAcquisition({
      ...bulkRequest,
      purchase_price: 10,
      freight_cost: 2.5,
      notes: `alloc-even-${stamp}`,
      items: [
        { ...lineBase, sku: `${skuBulk}-even-a`, quantity: 1 },
        { ...lineBase, sku: `${skuBulk}-even-b`, quantity: 1 }
      ]
    });
    const evenCents = Math.round(even.items.reduce((total, item) => total + item.allocated_cost, 0) * 100);
    check(
      'createAcquisition splits purchase price and freight evenly across blank lines',
      even.items.map((item) => item.allocated_cost).join() === '6.25,6.25' && evenCents === 1250,
      even.items.map((item) => item.allocated_cost)
    );

    const mixed = await createAcquisition({
      ...bulkRequest,
      purchase_price: 10,
      freight_cost: 0,
      notes: `alloc-mixed-${stamp}`,
      items: [
        { ...lineBase, sku: `${skuBulk}-mixed-explicit`, quantity: 1, allocated_cost: 3.33 },
        { ...lineBase, sku: `${skuBulk}-mixed-a`, quantity: 1 },
        { ...lineBase, sku: `${skuBulk}-mixed-b`, quantity: 1 }
      ]
    });
    check(
      'createAcquisition keeps an explicit line and gives leftover cents to the earliest blank units',
      mixed.items.map((item) => item.allocated_cost).join() === '3.33,3.34,3.33',
      mixed.items.map((item) => item.allocated_cost)
    );

    const explicitZero = await createAcquisition({
      ...bulkRequest,
      purchase_price: 10,
      freight_cost: 0,
      notes: `alloc-zero-${stamp}`,
      items: [
        { ...lineBase, sku: `${skuBulk}-zero`, quantity: 1, allocated_cost: 0 },
        { ...lineBase, sku: `${skuBulk}-rest`, quantity: 1 }
      ]
    });
    check(
      'an explicit zero stays zero and the blank line takes the landed cost',
      explicitZero.items.map((item) => item.allocated_cost).join() === '0,10',
      explicitZero.items.map((item) => item.allocated_cost)
    );

    const issueMessages = (result: ReturnType<typeof CreateAcquisitionRequest.safeParse>) =>
      result.success ? [] : result.error.issues.map((issue) => issue.message);

    const overAllocated = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      purchase_price: 10,
      freight_cost: 2.5,
      items: [{ ...lineBase, sku: skuBulk, quantity: 1, allocated_cost: 13 }]
    });
    check(
      'line totals above purchase price plus freight fail validation',
      issueMessages(overAllocated).includes(LINE_TOTALS_EXCEED_LANDED_COST),
      issueMessages(overAllocated)
    );

    const shortfall = CreateAcquisitionRequest.safeParse({
      ...bulkRequest,
      purchase_price: 10,
      items: [{ ...lineBase, sku: skuBulk, quantity: 1, allocated_cost: 4 }]
    });
    check(
      'line totals below the landed cost fail when every line has a total',
      issueMessages(shortfall).includes(LINE_TOTALS_LEAVE_A_SHORTFALL),
      issueMessages(shortfall)
    );

    throw new RollbackCheck();
  });
} catch (error) {
  if (!(error instanceof RollbackCheck)) throw error;
}

const afterNames = await listSupplierNames();
const afterItems = (await getItems()).items;
check('rollback removed the suppliers', ![canonical, wild, decoy].some((name) => afterNames.includes(name)));
check('rollback removed the items', !afterItems.some((item) => item.sku === skuA || item.sku === skuB));
check(
  'supplier names match the baseline',
  afterNames.length === beforeNames.length && beforeNames.every((name) => afterNames.includes(name))
);
check(
  'item ids match the baseline',
  afterItems.length === beforeItems.length && beforeItems.every((item) => afterItems.some((row) => row.id === item.id))
);

await db.close();
if (errorCount > 0) {
  spinner.stop();
} else {
  spinner.stop('✅ All tests complete');
}
