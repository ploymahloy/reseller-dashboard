import fs from "node:fs";

import { API_URL, AUTH_STATE_PATH, E2E_BUSINESS_NAME, E2E_EMAIL } from "../env";

type StorageState = {
  cookies: Array<{ name: string; value: string }>;
};

const sidCookie = (): string => {
  const state = JSON.parse(fs.readFileSync(AUTH_STATE_PATH, "utf8")) as StorageState;
  const sid = state.cookies.find((cookie) => cookie.name === "sid");
  if (!sid) throw new Error("Missing sid cookie in e2e storage state.");
  return `sid=${sid.value}`;
};

type ApiResult<T> = { status: number; json: T };

export const apiRequest = async <T>(
  method: string,
  path: string,
  body?: unknown
): Promise<ApiResult<T>> => {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Cookie: sidCookie(),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json: T = undefined as T;
  if (text) {
    try {
      json = JSON.parse(text) as T;
    } catch {
      throw new Error(`${method} ${path} returned non-JSON: ${text.slice(0, 200)}`);
    }
  }
  return { status: response.status, json };
};

export const expectOk = <T>(result: ApiResult<T>, allowed: number | number[] = [200, 201]): T => {
  const codes = Array.isArray(allowed) ? allowed : [allowed];
  if (!codes.includes(result.status)) {
    throw new Error(`API returned ${result.status}: ${JSON.stringify(result.json)}`);
  }
  return result.json;
};

export type Acquisition = {
  id: number;
  supplier_name: string;
  purchase_date: string;
  purchase_price: number;
  freight_cost: number;
  notes: string | null;
};

export type Item = {
  id: number;
  name: string;
  sku: string;
  status: string;
  list_price: number | null;
  listing_url: string;
  listings: Array<{ id: number; platform: string; status: string; url: string; price: number }>;
};

export type ItemPage = { items: Item[]; total_items: number };

export const seedSupplier = async (name: string) => {
  expectOk(await apiRequest("POST", "/suppliers", { name }), 201);
  return name;
};

export const seedAcquisition = async (input: {
  supplier_name: string;
  purchase_date?: string;
  purchase_price?: number;
  freight_cost?: number;
  notes?: string;
  items?: Array<{
    name: string;
    sku: string;
    condition?: string;
    quantity?: number;
    status?: string;
    allocated_cost?: number;
  }>;
}) =>
  expectOk<Acquisition>(
    await apiRequest("POST", "/acquisitions", {
      supplier_name: input.supplier_name,
      purchase_date: input.purchase_date ?? "2026-12-01T15:00:00.000Z",
      purchase_price: input.purchase_price ?? 20,
      freight_cost: input.freight_cost ?? 0,
      notes: input.notes ?? null,
      items: input.items,
    }),
    201
  );

export const seedReadyToListItem = async (stamp: string) => {
  const supplier = await seedSupplier(`E2E Supplier ${stamp}`);
  const acquisition = await seedAcquisition({
    supplier_name: supplier,
    notes: `ready-${stamp}`,
    purchase_price: 10,
    items: [
      {
        name: `Ready Item ${stamp}`,
        sku: `ready-${stamp}`,
        condition: "new",
        quantity: 1,
        status: "ready_to_list",
      },
    ],
  });
  const page = expectOk<ItemPage>(
    await apiRequest("GET", `/items?acquisition_id=${acquisition.id}&page_size=100`)
  );
  const item = page.items[0];
  if (!item) throw new Error("Expected seeded ready_to_list item.");
  return { supplier, acquisition, item };
};

export const seedListedItem = async (stamp: string, url = `https://example.com/listing/${stamp}`) => {
  const { supplier, acquisition, item } = await seedReadyToListItem(stamp);
  expectOk(
    await apiRequest("PATCH", `/items/${item.id}`, {
      list_price: 25,
      status: "ready_to_list",
    })
  );
  const listing = expectOk<{ id: number; platform: string; status: string }>(
    await apiRequest("POST", `/items/${item.id}/listings`, {
      platform: "other",
      price: 25,
      url,
    })
  );
  const refreshed = expectOk<ItemPage>(await apiRequest("GET", `/items?id=${item.id}`)).items[0];
  if (!refreshed || refreshed.status !== "listed") {
    throw new Error(`Expected listed item, got ${JSON.stringify(refreshed)}`);
  }
  return { supplier, acquisition, item: refreshed, listing, url };
};

export const sessionInitScript = () => {
  const session = JSON.stringify({ email: E2E_EMAIL, business_name: E2E_BUSINESS_NAME });
  return `sessionStorage.setItem("reseller.session", ${JSON.stringify(session)});`;
};
