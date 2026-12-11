export const WEIGHTS = [0.1, 0.5, 1];

// The only amounts the product accepts. Anything else is refused before a
// transaction is built, so a bad amount can never reach the chain.
export function validateGrams(g) {
  const n = Number(g);
  if (!WEIGHTS.includes(n)) throw new Error('Choose 0.1 g, 0.5 g or 1 g of gold.');
  return n;
}

export function memoFor(name, grams) {
  const who = (name || '').trim() || 'A guest';
  return `Shagun | ${who} | ${grams}g`;
}

export function gramsFromBalances(pre, post) {
  const after = post ? Number(post.uiTokenAmount.uiAmountString) : 0;
  const before = pre ? Number(pre.uiTokenAmount.uiAmountString) : 0;
  return after - before;
}

// Turns parsed transactions into gifts. A transaction only counts as a gift if
// it carries the Shagun memo and actually increased the couple's balance, so a
// failed or unrelated transfer can never appear in the ledger.
export function parseGifts(txs, { couple, mint }) {
  const out = [];
  for (const tx of txs) {
    if (!tx) continue;
    let memo = null;
    for (const ix of tx.transaction.message.instructions) {
      if (ix.program === 'spl-memo' && typeof ix.parsed === 'string') memo = ix.parsed;
    }
    if (!memo || !memo.startsWith('Shagun')) continue;

    const pre = (tx.meta?.preTokenBalances || []).find((b) => b.owner === couple && b.mint === mint);
    const post = (tx.meta?.postTokenBalances || []).find((b) => b.owner === couple && b.mint === mint);
    const grams = gramsFromBalances(pre, post);
    if (!(grams > 0)) continue;

    const parts = memo.split('|').map((p) => p.trim());
    out.push({
      name: parts[1] || 'A guest',
      grams,
      signature: tx.transaction.signatures?.[0] || null,
      at: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    });
  }
  return out;
}

export function sumGifts(gifts) {
  const total = gifts.reduce((s, g) => s + Number(g.grams || 0), 0);
  return Math.round(total * 1e9) / 1e9;
}
