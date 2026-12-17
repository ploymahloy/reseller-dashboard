import { config as loadEnv } from "dotenv";
import path from "node:path";

const rootDir = process.cwd();
const e2eDir = path.join(rootDir, "e2e");

loadEnv({ path: path.join(rootDir, "server", ".env") });
loadEnv({ path: path.join(e2eDir, ".env"), override: true });

export const rootDirPath = rootDir;
export const e2eDirPath = e2eDir;

export const API_URL = process.env.API_URL ?? "http://localhost:3000";
/** Dedicated port so local Vite on 5173 cannot be mistaken for the e2e client. */
export const CLIENT_URL = process.env.CLIENT_URL ?? "http://localhost:5174";
export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://migrator:migrator@localhost:5433/reseller";

export const E2E_EMAIL = process.env.E2E_EMAIL ?? "e2e@example.invalid";
export const E2E_PASSWORD = process.env.E2E_PASSWORD ?? "e2e-password-ok";
export const E2E_BUSINESS_NAME = process.env.E2E_BUSINESS_NAME ?? "E2E Test";

export const AUTH_STATE_PATH = path.join(e2eDir, ".auth", "user.json");
export const BUSINESS_ID_PATH = path.join(e2eDir, ".auth", "business-id.txt");
