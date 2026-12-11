import { Connection } from '@solana/web3.js';

// Public devnet endpoints, tried in order. The configured one wins; the rest are
// fallbacks so a single host throttling us does not turn into a visible error.
const ENDPOINTS = [
  process.env.SOLANA_RPC,
  'https://api.devnet.solana.com',
].filter(Boolean).filter((u, i, a) => a.indexOf(u) === i);

const COOLDOWN_MS = 45_000;
const badUntil = new Map(); // endpoint -> timestamp

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function transient(e) {
  const m = `${e?.message || ''}`.toLowerCase();
  return m.includes('429') || m.includes('too many requests') || m.includes('rate limit') ||
    m.includes('502') || m.includes('503') || m.includes('504') || m.includes('fetch failed') ||
    m.includes('timed out') || m.includes('econnreset') || m.includes('failed to get info about account');
}

function order() {
  const now = Date.now();
  const healthy = ENDPOINTS.filter((u) => (badUntil.get(u) || 0) < now);
  const cooling = ENDPOINTS.filter((u) => (badUntil.get(u) || 0) >= now);
  return [...healthy, ...cooling]; // if everything is cooling, still try something
}

// Runs fn(connection) with retries, exponential backoff and jitter, and endpoint
// rotation. Reads only: this never changes what the chain does.
export async function withConn(fn, { attempts = 3 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    const url = order()[i % ENDPOINTS.length];
    // Our own backoff handles throttling; the client's internal retries just add
    // requests to an endpoint that is already refusing us.
    const conn = new Connection(url, 'confirmed', { disableRetryOnRateLimit: true });
    try {
      return await fn(conn);
    } catch (e) {
      lastErr = e;
      if (!transient(e)) throw e;
      badUntil.set(url, Date.now() + COOLDOWN_MS);
      await sleep(150 * 2 ** i + Math.random() * 250);
    }
  }
  throw lastErr;
}

// Batch transaction reads, with a per-signature fallback: a throttled endpoint
// can reject the batch call itself, and one bad batch should not empty the page.
export async function parsedTransactions(signatures) {
  const list = (signatures || []).filter(Boolean);
  if (!list.length) return [];
  try {
    const out = await withConn((c) => c.getParsedTransactions(list, { maxSupportedTransactionVersion: 0 }));
    if (Array.isArray(out) && out.length === list.length) return out;
  } catch (e) { /* fall through to one at a time */ }
  // A throttled endpoint can refuse the batch. Read a few one at a time, then
  // give up: a page that waits a minute is worse than a page with fewer rows.
  const out = [];
  for (const s of list.slice(0, 6)) {
    try {
      out.push(await withConn((c) => c.getParsedTransaction(s, { maxSupportedTransactionVersion: 0 }), { attempts: 2 }));
    } catch (e) {
      out.push(null);
    }
  }
  while (out.length < list.length) out.push(null);
  return out;
}
