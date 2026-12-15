import http from 'node:http';
import type { Express } from 'express';

import { createApp } from '@/app.js';
import { runWithActiveTx } from './db.js';
import { getSuiteCookie } from './SuiteAuth.js';

export const createTestApp = () =>
  createApp({
    beforeRoutes: (app) => {
      app.use((_req, _res, next) => {
        runWithActiveTx(() => next());
      });
    }
  });

export const withTestServer = async <T>(app: Express, fn: (baseUrl: string) => Promise<T>): Promise<T> => {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
};

export const apiRequest = async (
  baseUrl: string,
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>
) => {
  const requestHeaders: Record<string, string> = { ...headers };
  if (requestHeaders['cookie'] === undefined) {
    const suiteCookie = getSuiteCookie();
    if (suiteCookie) requestHeaders['cookie'] = suiteCookie;
  }
  if (requestHeaders['cookie'] === '') delete requestHeaders['cookie'];
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: Object.keys(requestHeaders).length === 0 ? undefined : requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : null;
  return { status: response.status, json, headers: response.headers };
};

export const cookieHeader = (setCookie: string | null) => {
  if (!setCookie) return null;
  return setCookie.split(';', 1)[0] ?? null;
};

export const suiteFetch = (url: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  const suiteCookie = getSuiteCookie();
  if (suiteCookie && !headers.has('cookie')) headers.set('cookie', suiteCookie);
  return fetch(url, { ...init, headers });
};
