import { couple, coupleAta, mint, coupleGrams } from '../../../lib/solana.js';
import { withConn, parsedTransactions } from '../../../lib/rpc.js';
import { goldPrice } from '../../../lib/price.js';
import { parseGifts, sumGifts } from '../../../lib/gift.js';

const CACHE_MS = 30_000;
export const maxDuration = 60;
const PAGE = 20;
let cache = { at: 0, data: null };
let lastGood = null; // served if a refresh fails, so a busy network never shows an error page

async function readGifts(limit = PAGE) {
  const sigs = await withConn((c) => c.getSignaturesForAddress(coupleAta(), { limit }));
  const good = sigs.filter((s) => !s.err).map((s) => s.signature);
  if (!good.length) return [];
  // One call for the whole page where the endpoint allows it.
  const txs = await parsedTransactions(good);
  const out = [];
  for (const tx of txs) {
    const parsed = parseGifts([tx], { couple: couple().toBase58(), mint: mint().toBase58() });
    for (const g of parsed) out.push({ ...g, signature: tx.transaction.signatures?.[0] || g.signature });
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export async function GET(req) {
  const limit = Math.min(PAGE, Number(new URL(req.url).searchParams.get('limit')) || PAGE);
  const now = Date.now();
  if (cache.data && now - cache.at < CACHE_MS) return Response.json({ ...cache.data, cached: true });

  // The chain and the price are fetched separately: a price outage must not take
  // the ledger down with it.
  const [totalGrams, gifts, price] = await Promise.all([
    coupleGrams().catch(() => null),
    readGifts(limit).catch(() => null),
    goldPrice().then((p) => p).catch(() => null),
  ]);
  if (gifts === null || totalGrams === null) {
    if (lastGood) return Response.json({ ...lastGood, stale: true, staleReason: 'the network is busy' });
    return Response.json({ error: 'Could not reach Solana devnet just now.' }, { status: 502 });
  }
  const body = {
    totalGrams,
    gifts: gifts.slice(0, limit),
    giftCount: gifts.length,
    guests: gifts.length,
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
