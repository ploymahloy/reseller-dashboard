import { BASE_URL } from "@/api/config";

export type Session = {
  email: string;
  business_name: string;
};

const STORED_SESSION_KEY = "reseller.session";

const sessionStore = (): Storage | null => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};

const isSession = (value: unknown): value is Session => {
  if (typeof value !== "object" || value === null) return false;
  if (!("email" in value) || !("business_name" in value)) return false;
  return typeof value.email === "string" && typeof value.business_name === "string";
};

export const readStoredSession = (): Session | null => {
  const store = sessionStore();
  if (!store) return null;
  try {
    const raw = store.getItem(STORED_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export const writeStoredSession = (session: Session): void => {
  sessionStore()?.setItem(STORED_SESSION_KEY, JSON.stringify(session));
};

export const clearStoredSession = (): void => {
  sessionStore()?.removeItem(STORED_SESSION_KEY);
};

type AuthErrorBody = { error?: string };

const readError = async (response: Response, fallback: string) => {
  try {
    const body = (await response.json()) satisfies AuthErrorBody;
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
};

export const readSession = async (): Promise<Session | null> => {
  const response = await fetch(`${BASE_URL}/session`, { credentials: "include" });
  if (!response.ok) return null;
  return (await response.json()) satisfies Session;
};

export const login = async (email: string, password: string): Promise<Session> => {
  const response = await fetch(`${BASE_URL}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new Error(await readError(response, "Could not log in."));
  }
  return (await response.json()) satisfies Session;
};

export const registerAccount = async (
  email: string,
  password: string,
  businessName: string
): Promise<void> => {
  const response = await fetch(`${BASE_URL}/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, password, business_name: businessName }),
  });
  if (!response.ok) {
    throw new Error(await readError(response, "Could not create the account."));
  }
};

export const logout = async (): Promise<void> => {
  await fetch(`${BASE_URL}/session`, {
    method: "DELETE",
    credentials: "include",
  });
};
