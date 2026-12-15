export type MarketplaceRequest = {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
};

export type MarketplaceResponse = {
  status: number;
  body: string;
};

export type MarketplaceHttp = (request: MarketplaceRequest) => Promise<MarketplaceResponse>;

export const fetchHttp: MarketplaceHttp = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: AbortSignal.timeout(15_000)
  });
  return { status: response.status, body: await response.text() };
};

export const readJson = <T>(response: MarketplaceResponse): T | null => {
  try {
    return JSON.parse(response.body) satisfies T;
  } catch {
    return null;
  }
};
