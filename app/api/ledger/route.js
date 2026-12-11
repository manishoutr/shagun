import { COUPLE, COUPLE_ATA, MINT, coupleGrams } from '../../../lib/solana';
import { withConn } from '../../../lib/rpc';
import { goldPrice } from '../../../lib/price';
import { parseGifts } from '../../../lib/gift';

let cache = { at: 0, data: null };
let lastGood = null; // served if a refresh fails, so a busy network never shows an error page

async function readGifts(limit = 20) {
  const sigs = await withConn((c) => c.getSignaturesForAddress(COUPLE_ATA, { limit }));
  const out = [];
  for (const s of sigs) {
    if (s.err) continue;
    let tx;
    try {
      tx = await withConn((c) => c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 }));
    } catch (e) { continue; }
    if (!tx) continue;

    const parsed = parseGifts([tx], { couple: COUPLE.toBase58(), mint: MINT.toBase58() });
    for (const g of parsed) out.push({ ...g, signature: s.signature });
  }
  return out;
}

export async function GET() {
  const now = Date.now();
  if (cache.data && now - cache.at < 10000) return Response.json({ ...cache.data, cached: true });
  try {
    const [totalGrams, price] = await Promise.all([coupleGrams(), goldPrice()]);
    const gifts = await readGifts();
    const body = {
      totalGrams,
      guests: gifts.length,
      gifts,
      perGramInr: price.perGramInr,
      priceFetchedAt: price.fetchedAt,
      couple: COUPLE.toBase58(),
      fetchedAt: new Date().toISOString(),
      cached: false,
    };
    cache = { at: now, data: body };
    lastGood = body;
    return Response.json(body);
  } catch (e) {
    if (lastGood) {
      return Response.json({ ...lastGood, stale: true, staleReason: 'the network is busy', fetchedAt: lastGood.fetchedAt });
    }
    return Response.json({ error: e.message }, { status: 502 });
  }
}
