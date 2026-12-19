import { readApiResponse } from './api-response.js';

export const customerId = 'himalayan';
export const maxDraftProducts = 250;
export const maxDraftCases = 100_000;
const dollars = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

export const money = cents => dollars.format((cents ?? 0) / 100);

export function displayDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney'
  }).format(new Date(value));
}

export function buyerURL(path) {
  return `/api${path}${path.includes('?') ? '&' : '?'}customer=${customerId}`;
}

export async function api(path, { method = 'GET', body, signal, headers } = {}) {
  const response = await fetch(buyerURL(path), {
    method, signal,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  return readApiResponse(response, 'The request could not be completed.');
}

export const signature = lines => lines
  .map(({ productId, qty }) => `${productId}:${qty}`).sort().join('|');
