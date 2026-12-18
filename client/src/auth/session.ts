import { BASE_URL } from "@/api/config";
import { SessionView, type SessionView as Session } from "shared/session.schema";

export type { Session };

const STORED_SESSION_KEY = "reseller.session";

const sessionStore = (): Storage | null => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};

const parseSession = (value: unknown): Session | null => {
  const parsed = SessionView.safeParse(value);
  return parsed.success ? parsed.data : null;
};

export const readStoredSession = (): Session | null => {
  const store = sessionStore();
  if (!store) return null;
  try {
    const raw = store.getItem(STORED_SESSION_KEY);
    if (!raw) return null;
    return parseSession(JSON.parse(raw));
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
  return parseSession(await response.json());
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
  const session = parseSession(await response.json());
  if (!session) throw new Error("Could not log in.");
  return session;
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
