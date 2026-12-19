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
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || 'The request could not be completed.');
    error.status = response.status;
    error.details = data.details;
    throw error;
  }
  return data;
}

export const signature = lines => lines
  .map(({ productId, qty }) => `${productId}:${qty}`).sort().join('|');
