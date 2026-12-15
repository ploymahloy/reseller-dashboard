import { createHash, randomBytes } from 'node:crypto';

import { getConnection, saveConnection } from './connection.service.js';
import { fetchHttp, readJson, type MarketplaceHttp } from './http.js';

export type EbayConfig = {
  clientId: string;
  clientSecret: string;
  ruName: string;
  sandbox: boolean;
};

export type EtsyConfig = {
  clientId: string;
  redirectUri: string;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
};

const pending = new Map<string, {
  platform: 'ebay' | 'etsy';
  business_id: number;
  verifier?: string;
  expires: number;
}>();

export const ebayConfigFromEnv = (): EbayConfig | null => {
  const clientId = process.env['EBAY_CLIENT_ID'];
  const clientSecret = process.env['EBAY_CLIENT_SECRET'];
  const ruName = process.env['EBAY_RUNAME'];
  if (!clientId || !clientSecret || !ruName) return null;
  return {
    clientId,
    clientSecret,
    ruName,
    sandbox: process.env['EBAY_ENV'] !== 'production'
  };
};

export const etsyConfigFromEnv = (): EtsyConfig | null => {
  const clientId = process.env['ETSY_CLIENT_ID'];
  if (!clientId) return null;
  const api = process.env['PUBLIC_API_URL'] ?? 'http://localhost:3000';
  return { clientId, redirectUri: `${api}/marketplace/etsy/callback` };
};

export const ebayApiRoot = (sandbox: boolean) =>
  sandbox ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com';

export const ebayAuthRoot = (sandbox: boolean) =>
  sandbox ? 'https://auth.sandbox.ebay.com' : 'https://auth.ebay.com';

const rememberState = (businessId: number, platform: 'ebay' | 'etsy', verifier?: string) => {
  const state = randomBytes(16).toString('hex');
  pending.set(state, { platform, business_id: businessId, verifier, expires: Date.now() + 10 * 60 * 1000 });
  return state;
};

export const takeState = (state: string, platform: 'ebay' | 'etsy') => {
  const saved = pending.get(state);
  pending.delete(state);
  if (!saved || saved.platform !== platform || saved.expires < Date.now()) return null;
  return saved;
};

const EBAY_SCOPES = [
  'https://api.ebay.com/oauth/api_scope/sell.inventory',
  'https://api.ebay.com/oauth/api_scope/sell.account',
  'https://api.ebay.com/oauth/api_scope/sell.fulfillment'
].join(' ');

export const ebayAuthorizeUrl = (config: EbayConfig, businessId: number) => {
  const state = rememberState(businessId, 'ebay');
  const url = new URL('/oauth2/authorize', ebayAuthRoot(config.sandbox));
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.ruName);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', EBAY_SCOPES);
  url.searchParams.set('state', state);
  return url.toString();
};

export const exchangeEbayCode = async (
  businessId: number,
  config: EbayConfig,
  code: string,
  http: MarketplaceHttp = fetchHttp,
  tokenUrl = `${ebayApiRoot(config.sandbox)}/identity/v1/oauth2/token`
): Promise<void> => {
  const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.ruName
  });
  const response = await http({
    method: 'POST',
    url: tokenUrl,
    headers: {
      authorization: `Basic ${credentials}`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: body.toString()
  });
  const token = readJson<TokenResponse>(response);
  if (response.status >= 400 || !token?.access_token) {
    throw new Error('eBay rejected the authorization code.');
  }
  const current = await getConnection(businessId, 'ebay');
  await saveConnection({
    business_id: businessId,
    platform: 'ebay',
    access_token: token.access_token,
    refresh_token: token.refresh_token ?? '',
    expires_at: token.expires_in ? new Date(Date.now() + token.expires_in * 1000) : null,
    settings: current?.settings ?? {}
  });
};

export const etsyAuthorizeUrl = (config: EtsyConfig, businessId: number) => {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = rememberState(businessId, 'etsy', verifier);
  const url = new URL('https://www.etsy.com/oauth/connect');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('scope', 'listings_r listings_w shops_r transactions_r');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
};

export const exchangeEtsyCode = async (
  businessId: number,
  config: EtsyConfig,
  code: string,
  verifier: string,
  http: MarketplaceHttp = fetchHttp,
  tokenUrl = 'https://api.etsy.com/v3/public/oauth/token'
): Promise<void> => {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    code,
    code_verifier: verifier
  });
  const response = await http({
    method: 'POST',
    url: tokenUrl,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  const token = readJson<TokenResponse>(response);
  if (response.status >= 400 || !token?.access_token) {
    throw new Error('Etsy rejected the authorization code.');
  }
  const userId = token.access_token.split('.')[0] ?? '';
  const current = await getConnection(businessId, 'etsy');
  await saveConnection({
    business_id: businessId,
    platform: 'etsy',
    access_token: token.access_token,
    refresh_token: token.refresh_token ?? '',
    expires_at: token.expires_in ? new Date(Date.now() + token.expires_in * 1000) : null,
    external_account_id: userId,
    settings: {
      ...current?.settings,
      etsy: { shop_id: current?.settings.etsy?.shop_id ?? userId, shipping_profile_id: current?.settings.etsy?.shipping_profile_id }
    }
  });
};

export const acceptWhatnotToken = async (
  businessId: number,
  token: string,
  http: MarketplaceHttp = fetchHttp,
  baseUrl = 'https://api.whatnot.com/seller-api/rest/v2'
): Promise<void> => {
  const response = await http({
    method: 'GET',
    url: `${baseUrl}/me`,
    headers: { authorization: `Bearer ${token}` }
  });
  const profile = readJson<{ id?: string }>(response);
  if (response.status >= 400 || !profile) {
    throw new Error('Whatnot rejected that token.');
  }
  const current = await getConnection(businessId, 'whatnot');
  await saveConnection({
    business_id: businessId,
    platform: 'whatnot',
    access_token: token,
    external_account_id: profile.id ?? '',
    settings: current?.settings ?? {}
  });
};
