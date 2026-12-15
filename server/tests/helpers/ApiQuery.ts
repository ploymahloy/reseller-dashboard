import { apiRequest } from './http.js';

export const toQuery = (params: Record<string, string | number | boolean | Date | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    search.set(key, value instanceof Date ? value.toISOString() : String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
};

export const getJson = async <T>(
  baseUrl: string,
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; json: T }> => {
  const result = await apiRequest(baseUrl, method, path, body);
  return { status: result.status, json: result.json satisfies T };
};
