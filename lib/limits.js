import * as spl from '@solana/spl-token';
import { withConn } from './rpc.js';
import { mint, TOKEN_2022 } from './solana.js';
import { budget } from './gift.js';

// Per-instance sliding window. It is best-effort: a cold start or a second
// server instance starts with an empty window. The demo key and the gold budget
// are the real backstops.
const WINDOW_MS = 60 * 60 * 1000;
const PER_IP = Number(process.env.DEMO_GIFTS_PER_IP || 20);
const hits = new Map();

export function clientIp(req) {
  const fwd = req.headers.get('x-forwarded-for') || '';
  const ip = (fwd.split(',')[0] || req.headers.get('x-real-ip') || 'local').trim();
  return ip || 'local';
}

// Only calls that actually give gold are counted, so reloading the page or
// opening the receipt never uses up a guest's allowance.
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

// How much demo gold may still be minted. Read from the mint itself, so it needs
// no database.
export async function supplyState() {
  const cap = budget();
  const m = await withConn((c) => spl.getMint(c, mint(), 'confirmed', TOKEN_2022));
  const issued = Number(m.supply) / 1e9;
  const remaining = Math.max(0, cap - issued);
  return { cap, issued, remaining, ok: remaining > 0 };
}
