import { couple, coupleAta, mint, coupleGrams } from '../../../lib/solana.js';
import { withConn } from '../../../lib/rpc.js';
import { goldPrice } from '../../../lib/price.js';
import { parseGifts } from '../../../lib/gift.js';
import { ledgerFallback } from '../../../lib/ledger-fallback.js';

export const maxDuration = 60;

const CACHE_MS = 45_000;
const LISTED = 10; // gift rows read in full; the count comes from the memos
let cache = { at: 0, data: null };
let lastGood = null; // served if a refresh fails, so a busy network never shows an error page

function withDeadline(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('deadline')), ms)),
  ]);
}

async function readLedger() {
  // One signature list carries each transaction's memo, so the number of gifts is
  // the number of Shagun memos, not the number of signatures on the account (which
  // includes the account's own creation and any transfer without a memo).
  const sigs = await withConn((c) => c.getSignaturesForAddress(coupleAta(), { limit: 100 }), { attempts: 2 });
  const good = sigs.filter((s) => !s.err);
  const giftSigs = good.filter((s) => typeof s.memo === 'string' && s.memo.includes('Shagun'));
  const gifts = [];
  const until = Date.now() + 6000;
  for (const s of giftSigs.slice(0, LISTED)) {
    if (Date.now() > until) break;
    try {
      const tx = await withConn((c) => c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 }), { attempts: 2 });
      for (const g of parseGifts([tx], { couple: couple().toBase58(), mint: mint().toBase58() })) {
        gifts.push({ ...g, signature: s.signature });
      }
    } catch (e) { /* skip this row, keep the page */ }
  }
  return { gifts, giftCount: giftSigs.length };
}

export async function GET() {
  const now = Date.now();
  if (cache.data && now - cache.at < CACHE_MS) return Response.json({ ...cache.data, cached: true });

  // The chain and the price are fetched separately: a price outage must not take
  // the ledger down with it, and a slow chain read must not hang the page.
  const priceP = goldPrice().then((p) => p).catch(() => null);
  const price = await Promise.race([priceP, new Promise((r) => setTimeout(() => r(null), 1500))]);
  const priceBits = { perGramInr: price?.perGramInr ?? null, priceFetchedAt: price?.fetchedAt ?? null };

  try {
    // A warm instance can afford to wait for a full read; a cold one has nothing to
    // show in the meantime, so it degrades to the balance sooner.
    const budget = lastGood ? 14000 : 5000;
    const [totalGrams, read] = await withDeadline(Promise.all([coupleGrams(), readLedger()]), budget);
    const body = {
      totalGrams,
      gifts: read.gifts,
      giftCount: read.giftCount,
      guests: read.giftCount,
      ...priceBits,
      priceUnavailable: !price,
      listed: Math.min(read.gifts.length, LISTED),
      couple: couple().toBase58(),
      fetchedAt: new Date().toISOString(),
      cached: false,
    };
    cache = { at: now, data: body };
    lastGood = body;
    return Response.json(body);
  } catch (e) {
    // A throttled devnet must not turn into "Not loading": answer with the last
    // good read, or with the balance alone if this instance has none.
    let totalGrams = null;
    try {
      totalGrams = await withDeadline(coupleGrams(), 2500);
    } catch (e2) { /* nothing readable right now */ }
    const { status, body } = ledgerFallback({
      lastGood,
      totalGrams,
      ...priceBits,
      couple: couple().toBase58(),
    });
    return Response.json(body, { status });
  }
}
