import { createHmac, timingSafeEqual } from 'node:crypto';

import { publicApiUrl } from './image.service.js';

export const MEDIA_SIGNATURE_TTL_SECONDS = 900;

const secret = () => {
  const value = process.env['MEDIA_SIGNING_SECRET'];
  if (!value) throw new Error('MEDIA_SIGNING_SECRET is required.');
  return value;
};

const sign = (businessId: number, storageKey: string, exp: number) =>
  createHmac('sha256', secret()).update(`${businessId}.${storageKey}.${exp}`).digest('base64url');

export const signMediaUrl = (businessId: number, storageKey: string, nowMs = Date.now()) => {
  const exp = Math.floor(nowMs / 1000) + MEDIA_SIGNATURE_TTL_SECONDS;
  const url = new URL(`${publicApiUrl()}/media/${storageKey}`);
  url.searchParams.set('b', String(businessId));
  url.searchParams.set('exp', String(exp));
  url.searchParams.set('sig', sign(businessId, storageKey, exp));
  return url.toString();
};

export const verifyMediaSignature = (input: {
  businessId: number;
  storageKey: string;
  exp: string;
  sig: string;
  nowMs?: number;
}) => {
  if (!/^\d+$/.test(input.exp)) return false;
  const exp = Number(input.exp);
  const now = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (exp < now || exp > now + MEDIA_SIGNATURE_TTL_SECONDS) return false;
  const expected = sign(input.businessId, input.storageKey, exp);
  const left = Buffer.from(expected);
  const right = Buffer.from(input.sig);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
};
