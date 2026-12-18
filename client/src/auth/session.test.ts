import { afterEach, describe, expect, it } from "vitest";

import { clearStoredSession, readStoredSession, writeStoredSession } from "./session";

const memory = new Map<string, string>();

const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
} satisfies Pick<Storage, "getItem" | "setItem" | "removeItem">;

Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: storage,
});

afterEach(() => {
  memory.clear();
});

describe("stored session", () => {
  it("restores the session view saved after login", () => {
    writeStoredSession({ email: "pat@example.com", business_name: "404 Wholesale" });
    expect(readStoredSession()).toEqual({ email: "pat@example.com", business_name: "404 Wholesale" });
  });

  it("ignores a stored value that is not a session view", () => {
    storage.setItem("reseller.session", JSON.stringify({ email: "pat@example.com" }));
    expect(readStoredSession()).toBeNull();
  });

  it("ignores a stored value whose fields are the wrong type", () => {
    storage.setItem("reseller.session", JSON.stringify({ email: 1, business_name: "404 Wholesale" }));
    expect(readStoredSession()).toBeNull();
  });

  it("clears the saved session view", () => {
    writeStoredSession({ email: "pat@example.com", business_name: "404 Wholesale" });
    clearStoredSession();
    expect(readStoredSession()).toBeNull();
  });
});
