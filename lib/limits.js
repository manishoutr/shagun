import * as spl from '@solana/spl-token';
import { conn, MINT, TOKEN_2022 } from './solana';

// In-process sliding window. Enough for a single instance; the supply cap below
// is the real backstop, and it is enforced on the chain, not in memory.
const WINDOW_MS = 60 * 60 * 1000;
const PER_IP = Number(process.env.DEMO_INITS_PER_IP || 8);
const hits = new Map();

export function clientIp(req) {
  const fwd = req.headers.get('x-forwarded-for') || '';
  const ip = (fwd.split(',')[0] || req.headers.get('x-real-ip') || 'local').trim();
  return ip || 'local';
}

export function rateLimit(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= PER_IP) {
    const mins = Math.max(1, Math.ceil((WINDOW_MS - (now - arr[0])) / 60000));
    hits.set(ip, arr);
    return { ok: false, retryAfterMinutes: mins };
  }
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  }
  return { ok: true };
}

// Total demo gold in existence is the mint's supply, so the cap needs no database.
export async function supplyState() {
  const cap = Number(process.env.DEMO_MAX_GRAMS || 250);
  const mint = await spl.getMint(conn, MINT, 'confirmed', TOKEN_2022);
  const issued = Number(mint.supply) / 1e9;
  return { cap, issued, remaining: Math.max(0, cap - issued), ok: issued < cap };
}
