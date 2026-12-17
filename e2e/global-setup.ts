import fs from "node:fs";
import path from "node:path";
import pg from "pg";

import {
  API_URL,
  AUTH_STATE_PATH,
  BUSINESS_ID_PATH,
  CLIENT_URL,
  DATABASE_URL,
  E2E_BUSINESS_NAME,
  E2E_EMAIL,
  E2E_PASSWORD,
} from "./env";
import { wipeBusinessInventory } from "./fixtures/cleanup";

const waitForApi = async (timeoutMs = 120_000) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${API_URL}/session`);
      if (response.status === 401 || response.ok) return;
    } catch {
      // server not ready
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`API at ${API_URL} did not become ready in time.`);
};

const ensureUser = async () => {
  const created = await fetch(`${API_URL}/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: E2E_EMAIL,
      password: E2E_PASSWORD,
      business_name: E2E_BUSINESS_NAME,
    }),
  });
  if (created.status !== 201 && created.status !== 409) {
    const body = await created.text();
    throw new Error(`Could not ensure e2e user (${created.status}): ${body}`);
  }
};

const loginCookie = async (): Promise<string> => {
  const response = await fetch(`${API_URL}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: E2E_EMAIL, password: E2E_PASSWORD }),
  });
  if (!response.ok) {
    throw new Error(`Could not log in e2e user (${response.status}).`);
  }
  const raw = response.headers.getSetCookie?.() ?? [];
  const sidLine = raw.find((line) => line.startsWith("sid="));
  const fallback = response.headers.get("set-cookie");
  const line = sidLine ?? fallback;
  if (!line) throw new Error("Login did not return a sid cookie.");
  const match = /(?:^|,\s*)sid=([^;]+)/.exec(line);
  if (!match?.[1]) throw new Error(`Could not parse sid from Set-Cookie: ${line}`);
  return match[1];
};

const resolveBusinessId = async (): Promise<number> => {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query<{ business_id: string }>(
      "SELECT business_id::text AS business_id FROM app_user WHERE email = $1",
      [E2E_EMAIL]
    );
    const row = result.rows[0];
    if (!row) throw new Error(`No app_user row for ${E2E_EMAIL}`);
    return Number(row.business_id);
  } finally {
    await client.end();
  }
};

const writeStorageState = (sid: string) => {
  fs.mkdirSync(path.dirname(AUTH_STATE_PATH), { recursive: true });
  const state = {
    cookies: [
      {
        name: "sid",
        value: sid,
        domain: "localhost",
        path: "/",
        expires: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
        httpOnly: true,
        secure: false,
        sameSite: "Lax" as const,
      },
    ],
    origins: [
      {
        origin: CLIENT_URL,
        localStorage: [],
      },
    ],
  };
  fs.writeFileSync(AUTH_STATE_PATH, JSON.stringify(state, null, 2));
};

export default async function globalSetup() {
  await waitForApi();
  await ensureUser();
  const sid = await loginCookie();
  const businessId = await resolveBusinessId();
  fs.mkdirSync(path.dirname(BUSINESS_ID_PATH), { recursive: true });
  fs.writeFileSync(BUSINESS_ID_PATH, String(businessId));
  writeStorageState(sid);
  await wipeBusinessInventory(businessId);
}
