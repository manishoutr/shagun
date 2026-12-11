import { couple, coupleAta, mint, coupleGrams } from '../../../lib/solana.js';
import { withConn } from '../../../lib/rpc.js';
import { goldPrice } from '../../../lib/price.js';
import { parseGifts } from '../../../lib/gift.js';

export const maxDuration = 60;

const CACHE_MS = 45_000;
const LISTED = 10; // gifts read in full; the count comes from the signature list
let cache = { at: 0, data: null };
let lastGood = null; // served if a refresh fails, so a busy network never shows an error page

function withDeadline(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('deadline')), ms)),
  ]);
}

async function readLedger() {
  // One signature list, then the most recent transfers read one at a time with a
  // time budget: a throttled endpoint costs us rows, never the whole page.
  const sigs = await withConn((c) => c.getSignaturesForAddress(coupleAta(), { limit: 25 }), { attempts: 2 });
  const good = sigs.filter((s) => !s.err);
  const gifts = [];
  const until = Date.now() + 6000;
  for (const s of good.slice(0, LISTED)) {
    if (Date.now() > until) break;
    try {
      const tx = await withConn((c) => c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 }), { attempts: 2 });
      for (const g of parseGifts([tx], { couple: couple().toBase58(), mint: mint().toBase58() })) {
        gifts.push({ ...g, signature: s.signature });
      }
    } catch (e) { /* skip this row, keep the page */ }
  }
  return { gifts, giftCount: good.length };
}

export async function GET() {
  const now = Date.now();
  if (cache.data && now - cache.at < CACHE_MS) return Response.json({ ...cache.data, cached: true });

  // The chain and the price are fetched separately: a price outage must not take
  // the ledger down with it, and a slow chain read must not hang the page.
  const priceP = goldPrice().then((p) => p).catch(() => null);
  let totalGrams = null;
  let read = null;
  try {
    [totalGrams, read] = await withDeadline(Promise.all([coupleGrams(), readLedger()]), 20000);
  } catch (e) {
    if (lastGood) return Response.json({ ...lastGood, stale: true, staleReason: 'the network is busy' });
    return Response.json({ error: 'Could not reach Solana devnet just now.' }, { status: 502 });
  }
  const price = await Promise.race([priceP, new Promise((r) => setTimeout(() => r(null), 1500))]);

  const body = {
    totalGrams,
    gifts: read.gifts,
    giftCount: read.giftCount,
    guests: read.giftCount,
    perGramInr: price?.perGramInr ?? null,
    priceFetchedAt: price?.fetchedAt ?? null,
    priceUnavailable: !price,
    couple: couple().toBase58(),
    fetchedAt: new Date().toISOString(),
    cached: false,
  };
  cache = { at: now, data: body };
  lastGood = body;
  return Response.json(body);
}
