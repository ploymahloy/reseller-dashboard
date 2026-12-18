import type { ItemCondition, ItemStatus } from '@/item/item.schema.js';
import type { ListingDetails, ListingPlatform, ListingStatus } from '@/listing/listing.schema.js';

export type SeedListing = {
  platform: ListingPlatform;
  price: number;
  url: string;
  status?: ListingStatus;
  last_error?: string;
  details?: ListingDetails;
};

export type SeedItem = {
  name: string;
  sku: string;
  condition: ItemCondition;
  quantity?: number;
  allocated_cost: number;
  status: ItemStatus;
  list_price?: number;
  sold_price?: number;
  sold_at?: string;
  listings?: SeedListing[];
  photos?: number;
};

export type SeedLot = {
  supplier_name: string;
  purchase_date: string;
  purchase_price: number;
  freight_cost: number;
  manifest?: string;
  notes?: string;
  items: SeedItem[];
};

export const SEED_SUPPLIERS = [
  'B-Stock',
  'Liquidation.com',
  'Direct Liquidation',
  'Pallet Auction Co'
] as const;

const listingUrl = (platform: ListingPlatform, slug: string) => {
  switch (platform) {
    case 'ebay':
      return `https://www.ebay.com/itm/${slug}`;
    case 'etsy':
      return `https://www.etsy.com/listing/${slug}`;
    case 'whatnot':
      return `https://www.whatnot.com/listing/${slug}`;
    case 'poshmark':
      return `https://poshmark.com/listing/${slug}`;
    case 'mercari':
      return `https://www.mercari.com/us/item/${slug}`;
    case 'depop':
      return `https://www.depop.com/products/${slug}`;
    case 'facebook':
      return `https://www.facebook.com/marketplace/item/${slug}`;
    case 'other':
      return `https://example.com/listings/${slug}`;
  }
};

const active = (platform: ListingPlatform, slug: string, price: number, extra: Partial<SeedListing> = {}): SeedListing => ({
  platform,
  price,
  url: listingUrl(platform, slug),
  status: 'active',
  ...extra
});

export const SEED_LOTS: SeedLot[] = [
  {
    supplier_name: 'B-Stock',
    purchase_date: '2026-10-05T15:00:00.000Z',
    purchase_price: 300,
    freight_cost: 45,
    manifest: 'bst-1005-manifest.csv',
    notes: 'October truckload, mixed home goods',
    items: [
      { name: 'Harbor Floor Lamp', sku: 'bst-lamp', condition: 'used_fair', allocated_cost: 30, status: 'purchased' },
      { name: 'Oak Side Table', sku: 'bst-table', condition: 'used_good', allocated_cost: 25, status: 'purchased' },
      { name: 'Sony A6000 Camera', sku: 'bst-cam', condition: 'like_new', allocated_cost: 35, status: 'inspecting' },
      { name: 'Bose QC35 Headphones', sku: 'bst-qc35', condition: 'refurbished', allocated_cost: 30, status: 'prep_required' },
      { name: 'Instant Pot Duo', sku: 'bst-ip', condition: 'new', allocated_cost: 45, status: 'ready_to_list', list_price: 89 },
      { name: 'Dyson V8 Vacuum', sku: 'bst-dyson', condition: 'like_new', allocated_cost: 45, status: 'ready_to_list', list_price: 179 },
      { name: 'KitchenAid Mixer', sku: 'bst-mixer', condition: 'refurbished', allocated_cost: 45, status: 'ready_to_list', list_price: 199 },
      { name: 'Nike Pegasus 40', sku: 'bst-peg', condition: 'used_good', allocated_cost: 45, status: 'ready_to_list', list_price: 64 },
      { name: 'Yeti Rambler 26oz', sku: 'bst-yeti', condition: 'new', allocated_cost: 45, status: 'ready_to_list', list_price: 28 }
    ]
  },
  {
    supplier_name: 'Liquidation.com',
    purchase_date: '2026-11-12T15:00:00.000Z',
    purchase_price: 720,
    freight_cost: 80,
    notes: 'November apparel and electronics pallet',
    items: [
      { name: 'Patagonia Fleece', sku: 'liq-fleece', condition: 'used_good', allocated_cost: 40, status: 'ready_to_list', list_price: 78 },
      { name: 'Lodge Cast Iron 12in', sku: 'liq-lodge', condition: 'used_fair', allocated_cost: 40, status: 'ready_to_list', list_price: 42 },
      { name: 'Kindle Paperwhite', sku: 'liq-kindle', condition: 'like_new', allocated_cost: 40, status: 'ready_to_list', list_price: 95 },
      { name: 'Le Creuset Mug Set', sku: 'liq-mugs', condition: 'new', allocated_cost: 40, status: 'ready_to_list', list_price: 36 },
      { name: 'Theragun Mini', sku: 'liq-thera', condition: 'refurbished', allocated_cost: 40, status: 'ready_to_list', list_price: 129 },
      { name: 'Allbirds Tree Runners', sku: 'liq-birds', condition: 'used_good', allocated_cost: 40, status: 'ready_to_list', list_price: 58 },
      {
        name: 'Hydro Flask 32oz',
        sku: 'liq-flask',
        condition: 'new',
        allocated_cost: 40,
        status: 'ready_to_list',
        list_price: 32,
        listings: [{ platform: 'etsy', price: 32, url: '', status: 'draft' }]
      },
      {
        name: 'Canon EOS M50',
        sku: 'liq-canon',
        condition: 'like_new',
        allocated_cost: 65,
        status: 'listed',
        list_price: 449,
        photos: 2,
        listings: [
          active('ebay', 'seed-canon', 449, {
            details: {
              aspects: [
                { name: 'Brand', value: 'Canon' },
                { name: 'Model', value: 'EOS M50' }
              ],
              dimensions: {
                weight: 14,
                weight_unit: 'ounce',
                length: 8,
                width: 6,
                height: 5,
                dimension_unit: 'inch'
              }
            }
          })
        ]
      },
      {
        name: 'iPad Air 5',
        sku: 'liq-ipad',
        condition: 'refurbished',
        allocated_cost: 65,
        status: 'listed',
        list_price: 389,
        photos: 1,
        listings: [active('etsy', 'seed-ipad', 389)]
      },
      {
        name: 'Nintendo Switch OLED',
        sku: 'liq-switch',
        condition: 'used_good',
        allocated_cost: 65,
        status: 'listed',
        list_price: 279,
        photos: 1,
        listings: [active('whatnot', 'seed-switch', 279)]
      },
      {
        name: 'Lululemon Align Leggings',
        sku: 'liq-align',
        condition: 'new',
        allocated_cost: 65,
        status: 'listed',
        list_price: 68,
        listings: [active('poshmark', 'seed-align', 68)]
      },
      {
        name: 'Coach Crossbody',
        sku: 'liq-coach',
        condition: 'used_fair',
        allocated_cost: 65,
        status: 'listed',
        list_price: 120,
        listings: [active('mercari', 'seed-coach', 120)]
      },
      {
        name: 'Vintage Levi 501s',
        sku: 'liq-levi',
        condition: 'used_good',
        allocated_cost: 65,
        status: 'listed',
        list_price: 54,
        listings: [active('depop', 'seed-levi', 54)]
      },
      {
        name: 'DeWalt Drill Kit',
        sku: 'liq-dewalt',
        condition: 'refurbished',
        allocated_cost: 65,
        status: 'listed',
        list_price: 99,
        listings: [active('facebook', 'seed-dewalt', 99)]
      },
      {
        name: 'Roomba 694',
        sku: 'liq-roomba',
        condition: 'used_good',
        allocated_cost: 65,
        status: 'listed',
        list_price: 149,
        listings: [active('other', 'seed-roomba', 149)]
      }
    ]
  },
  {
    supplier_name: 'Direct Liquidation',
    purchase_date: '2026-11-28T15:00:00.000Z',
    purchase_price: 500,
    freight_cost: 0,
    notes: 'Customer returns, freight included',
    items: [
      {
        name: 'Apple Watch SE',
        sku: 'dir-watch',
        condition: 'like_new',
        allocated_cost: 50,
        status: 'listed',
        list_price: 169,
        photos: 1,
        listings: [active('ebay', 'seed-watch', 169)]
      },
      {
        name: 'Vitamix 5200',
        sku: 'dir-vitamix',
        condition: 'refurbished',
        allocated_cost: 50,
        status: 'listed',
        list_price: 249,
        listings: [active('etsy', 'seed-vitamix', 249)]
      },
      {
        name: 'Canada Goose Vest',
        sku: 'dir-goose',
        condition: 'used_good',
        allocated_cost: 50,
        status: 'listed',
        list_price: 210,
        listings: [active('poshmark', 'seed-goose', 210)]
      },
      {
        name: 'Breville Barista',
        sku: 'dir-breville',
        condition: 'used_fair',
        allocated_cost: 50,
        status: 'listed',
        list_price: 320,
        listings: [active('facebook', 'seed-breville', 320)]
      },
      {
        name: 'Sony WH-1000XM5',
        sku: 'dir-sony',
        condition: 'new',
        allocated_cost: 60,
        status: 'listed',
        list_price: 278,
        photos: 2,
        listings: [active('ebay', 'seed-sony', 278), active('mercari', 'seed-sony-m', 285)]
      },
      {
        name: 'GoPro Hero 12',
        sku: 'dir-gopro',
        condition: 'like_new',
        allocated_cost: 50,
        status: 'listed',
        list_price: 229,
        listings: [
          active('whatnot', 'seed-gopro', 229, {
            last_error: 'Whatnot rejected the listing photo.'
          })
        ]
      },
      {
        name: 'Samsonite Carry-On',
        sku: 'dir-samson',
        condition: 'used_good',
        allocated_cost: 40,
        status: 'unlisted',
        list_price: 95,
        listings: [{ platform: 'ebay', price: 95, url: listingUrl('ebay', 'seed-samson'), status: 'ended' }]
      },
      {
        name: 'Traeger Grill Cover',
        sku: 'dir-traeger',
        condition: 'new',
        allocated_cost: 40,
        status: 'unlisted',
        list_price: 48,
        listings: [{ platform: 'other', price: 48, url: listingUrl('other', 'seed-traeger'), status: 'ended' }]
      },
      {
        name: 'Dyson Airwrap',
        sku: 'dir-airwrap',
        condition: 'refurbished',
        allocated_cost: 55,
        status: 'returned',
        list_price: 399,
        sold_price: 380,
        sold_at: '2026-12-03T16:00:00.000Z',
        listings: [{ platform: 'mercari', price: 399, url: listingUrl('mercari', 'seed-airwrap'), status: 'sold' }]
      },
      {
        name: 'Peloton Bike Shoes',
        sku: 'dir-peloton',
        condition: 'used_fair',
        allocated_cost: 55,
        status: 'returned',
        list_price: 42,
        sold_price: 40,
        sold_at: '2026-12-08T16:00:00.000Z',
        listings: [{ platform: 'depop', price: 42, url: listingUrl('depop', 'seed-peloton'), status: 'sold' }]
      }
    ]
  },
  {
    supplier_name: 'Pallet Auction Co',
    purchase_date: '2026-12-02T15:00:00.000Z',
    purchase_price: 540,
    freight_cost: 60,
    manifest: 'pac-1202.txt',
    notes: 'Local auction, salvage mixed in',
    items: [
      {
        name: 'MacBook Air M1',
        sku: 'pac-mba',
        condition: 'used_good',
        allocated_cost: 40,
        status: 'sold',
        list_price: 520,
        sold_price: 610,
        sold_at: '2026-11-15T18:00:00.000Z',
        listings: [{ platform: 'ebay', price: 520, url: listingUrl('ebay', 'seed-mba'), status: 'sold' }]
      },
      {
        name: 'Broken Drone Frame',
        sku: 'pac-drone',
        condition: 'salvage',
        allocated_cost: 45,
        status: 'sold',
        list_price: 40,
        sold_price: 22,
        sold_at: '2026-12-01T18:00:00.000Z',
        listings: [{ platform: 'other', price: 40, url: listingUrl('other', 'seed-drone'), status: 'sold' }]
      },
      {
        name: 'LG OLED 55in',
        sku: 'pac-oled',
        condition: 'like_new',
        allocated_cost: 50,
        status: 'sold',
        list_price: 799,
        sold_price: 740,
        sold_at: '2026-12-10T18:00:00.000Z',
        listings: [
          { platform: 'ebay', price: 799, url: listingUrl('ebay', 'seed-oled'), status: 'sold' },
          { platform: 'facebook', price: 820, url: listingUrl('facebook', 'seed-oled-fb'), status: 'end_pending' }
        ]
      },
      {
        name: 'Weber Kettle Grill',
        sku: 'pac-weber',
        condition: 'used_fair',
        allocated_cost: 55,
        status: 'shipped',
        list_price: 140,
        sold_price: 125,
        sold_at: '2026-11-20T18:00:00.000Z',
        listings: [{ platform: 'facebook', price: 140, url: listingUrl('facebook', 'seed-weber'), status: 'sold' }]
      },
      {
        name: 'Specialized Sirrus',
        sku: 'pac-bike',
        condition: 'used_good',
        allocated_cost: 60,
        status: 'shipped',
        list_price: 410,
        sold_price: 385,
        sold_at: '2026-12-05T18:00:00.000Z',
        listings: [{ platform: 'other', price: 410, url: listingUrl('other', 'seed-bike'), status: 'sold' }]
      },
      {
        name: 'Herman Miller Chair',
        sku: 'pac-aeron',
        condition: 'refurbished',
        allocated_cost: 50,
        status: 'completed',
        list_price: 650,
        sold_price: 720,
        sold_at: '2026-10-22T18:00:00.000Z',
        listings: [{ platform: 'ebay', price: 650, url: listingUrl('ebay', 'seed-aeron'), status: 'sold' }]
      },
      {
        name: 'Rolex-style Watch Lot',
        sku: 'pac-watch',
        condition: 'salvage',
        allocated_cost: 70,
        status: 'completed',
        list_price: 90,
        sold_price: 110,
        sold_at: '2026-12-12T18:00:00.000Z',
        listings: [{ platform: 'etsy', price: 90, url: listingUrl('etsy', 'seed-rlx'), status: 'sold' }]
      },
      { name: 'Cracked Monitor 27in', sku: 'pac-monitor', condition: 'salvage', allocated_cost: 35, status: 'scrapped' },
      { name: 'Water-Damaged Speaker', sku: 'pac-speaker', condition: 'salvage', allocated_cost: 40, status: 'scrapped' },
      {
        name: 'Amazon Basics HDMI 6ft',
        sku: 'pac-hdmi',
        condition: 'new',
        quantity: 3,
        allocated_cost: 90,
        status: 'purchased'
      },
      { name: 'Salvage Parts Bin', sku: 'pac-parts', condition: 'salvage', allocated_cost: 65, status: 'inspecting' }
    ]
  },
  {
    supplier_name: 'B-Stock',
    purchase_date: '2026-12-10T15:00:00.000Z',
    purchase_price: 160,
    freight_cost: 20,
    notes: 'Small restock, still being processed',
    items: [
      {
        name: 'Ninja Air Fryer',
        sku: 'bst-ninja',
        condition: 'new',
        allocated_cost: 50,
        status: 'sold',
        list_price: 99,
        sold_price: 92,
        sold_at: '2026-12-14T18:00:00.000Z',
        listings: [{ platform: 'mercari', price: 99, url: listingUrl('mercari', 'seed-ninja'), status: 'sold' }]
      },
      {
        name: 'Fitbit Charge 6',
        sku: 'bst-fitbit',
        condition: 'like_new',
        allocated_cost: 40,
        status: 'sold',
        list_price: 80,
        sold_price: 28,
        sold_at: '2026-12-16T18:00:00.000Z',
        listings: [{ platform: 'poshmark', price: 80, url: listingUrl('poshmark', 'seed-fitbit'), status: 'sold' }]
      },
      { name: 'Unopened Board Game', sku: 'bst-game', condition: 'new', allocated_cost: 30, status: 'inspecting' },
      { name: 'Stained Area Rug', sku: 'bst-rug', condition: 'used_fair', allocated_cost: 25, status: 'prep_required' },
      { name: 'Mystery Smalls Box', sku: 'bst-smalls', condition: 'salvage', allocated_cost: 35, status: 'purchased' }
    ]
  },
  {
    supplier_name: 'Liquidation.com',
    purchase_date: '2026-12-15T15:00:00.000Z',
    purchase_price: 280,
    freight_cost: 20,
    notes: 'December closeout lot',
    items: [
      {
        name: 'Shark Robot Vacuum',
        sku: 'liq-shark',
        condition: 'refurbished',
        allocated_cost: 80,
        status: 'completed',
        list_price: 180,
        sold_price: 165,
        sold_at: '2026-12-17T18:00:00.000Z',
        listings: [{ platform: 'ebay', price: 180, url: listingUrl('ebay', 'seed-shark'), status: 'sold' }]
      },
      {
        name: 'North Face Jacket',
        sku: 'liq-tnf',
        condition: 'used_good',
        allocated_cost: 70,
        status: 'shipped',
        list_price: 130,
        sold_price: 118,
        sold_at: '2026-12-18T15:00:00.000Z',
        listings: [{ platform: 'depop', price: 130, url: listingUrl('depop', 'seed-tnf'), status: 'sold' }]
      },
      { name: 'Ceramic Planter Pair', sku: 'liq-planter', condition: 'new', allocated_cost: 50, status: 'ready_to_list', list_price: 34 },
      {
        name: 'Anker Power Bank',
        sku: 'liq-anker',
        condition: 'like_new',
        allocated_cost: 100,
        status: 'listed',
        list_price: 39,
        photos: 1,
        listings: [active('etsy', 'seed-anker', 39)]
      }
    ]
  }
];

export const landedCost = (lot: SeedLot) => lot.purchase_price + lot.freight_cost;

export const allocatedLotCost = (lot: SeedLot) =>
  lot.items.reduce((total, item) => total + item.allocated_cost, 0);
