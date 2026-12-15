import { BASE_URL } from "./config";

type Result<T, E = Error> =
  | { ok: true; data: T }
  | { ok: false; error: E };

export const upload = async <T>(url: string, body: FormData): Promise<Result<T>> => {
  try {
    const response = await fetch(`${BASE_URL}${url}`, {
      method: "POST",
      credentials: "include",
      body,
    });

    const payload = await response.json().catch(() => null) satisfies { error?: string } | T | null;
    if (!response.ok) {
      const message = payload && typeof payload === "object" && "error" in payload && payload.error
        ? payload.error
        : `HTTP ${response.status}`;
      return { ok: false, error: new Error(message) };
    }

    return { ok: true, data: payload satisfies T };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
};
