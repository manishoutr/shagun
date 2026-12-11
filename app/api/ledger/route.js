import { conn, COUPLE, COUPLE_ATA, MINT, coupleGrams } from '../../../lib/solana';
import { goldPrice } from '../../../lib/price';

let cache = { at: 0, data: null };

async function readGifts(limit = 20) {
  const sigs = await conn.getSignaturesForAddress(COUPLE_ATA, { limit });
  const out = [];
  for (const s of sigs) {
    if (s.err) continue;
    let tx;
    try {
      tx = await conn.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
    } catch (e) { continue; }
    if (!tx) continue;

    let memo = null;
    for (const ix of tx.transaction.message.instructions) {
      if (ix.program === 'spl-memo' && typeof ix.parsed === 'string') memo = ix.parsed;
    }
    if (!memo || !memo.startsWith('Shagun')) continue;

    let delta = 0;
    const pre = (tx.meta?.preTokenBalances || []).find(
      (b) => b.owner === COUPLE.toBase58() && b.mint === MINT.toBase58()
    );
    const post = (tx.meta?.postTokenBalances || []).find(
      (b) => b.owner === COUPLE.toBase58() && b.mint === MINT.toBase58()
    );
    if (post) {
      const before = pre ? Number(pre.uiTokenAmount.uiAmountString) : 0;
      const after = Number(post.uiTokenAmount.uiAmountString);
      delta = after - before;
    }
    if (delta <= 0) continue;

    const parts = memo.split('|').map((p) => p.trim());
    out.push({
      name: parts[1] || 'A guest',
      grams: delta,
      signature: s.signature,
      at: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
    });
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
    return Response.json(body);
  } catch (e) {
    return Response.json({ error: e.message }, { status: 502 });
  }
}
