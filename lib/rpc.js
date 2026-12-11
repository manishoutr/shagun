import { Connection } from '@solana/web3.js';

// Public devnet endpoints, tried in order. The configured one wins; the rest are
// fallbacks so a single host throttling us does not turn into a visible error.
const ENDPOINTS = [
  process.env.SOLANA_RPC,
  'https://api.devnet.solana.com',
  'https://rpc.ankr.com/solana_devnet',
].filter(Boolean).filter((u, i, a) => a.indexOf(u) === i);

const COOLDOWN_MS = 45_000;
const badUntil = new Map(); // endpoint -> timestamp

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function transient(e) {
  const m = `${e?.message || ''}`.toLowerCase();
  return m.includes('429') || m.includes('too many requests') || m.includes('rate limit') ||
    m.includes('502') || m.includes('503') || m.includes('504') || m.includes('fetch failed') ||
    m.includes('timed out') || m.includes('econnreset');
}

function order() {
  const now = Date.now();
  const healthy = ENDPOINTS.filter((u) => (badUntil.get(u) || 0) < now);
  const cooling = ENDPOINTS.filter((u) => (badUntil.get(u) || 0) >= now);
  return [...healthy, ...cooling]; // if everything is cooling, still try something
}

// Runs fn(connection) with retries, exponential backoff and jitter, and endpoint
// rotation. Reads only: this never changes what the chain does.
export async function withConn(fn, { attempts = 5 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    const url = order()[i % ENDPOINTS.length];
    const conn = new Connection(url, 'confirmed');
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

export function endpoints() {
  return order();
}
