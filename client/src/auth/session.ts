import { BASE_URL } from "@/api/config";

export type Session = {
  email: string;
  business_name: string;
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
