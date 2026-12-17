import fs from "node:fs";
import pg from "pg";

import { BUSINESS_ID_PATH, DATABASE_URL } from "../env";

export const readBusinessId = (): number => {
  const raw = fs.readFileSync(BUSINESS_ID_PATH, "utf8").trim();
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`Invalid e2e business id in ${BUSINESS_ID_PATH}`);
  }
  return id;
};

/** Wipe inventory for the dedicated e2e business. Keeps user/session/business. */
export const wipeBusinessInventory = async (businessId = readBusinessId()): Promise<void> => {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM listing WHERE business_id = $1", [businessId]);
    await client.query("DELETE FROM item_image WHERE business_id = $1", [businessId]);
    await client.query("DELETE FROM item WHERE business_id = $1", [businessId]);
    await client.query("DELETE FROM acquisition WHERE business_id = $1", [businessId]);
    await client.query("DELETE FROM supplier WHERE business_id = $1", [businessId]);
    await client.query("DELETE FROM marketplace_connection WHERE business_id = $1", [businessId]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
};
