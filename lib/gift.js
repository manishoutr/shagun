export const WEIGHTS = [0.1, 0.5, 1];

// Total demo gold the deployment allows itself to mint. A budget, not a chain
// rule: it is checked before every mint.
export function budget() {
  return Number(process.env.DEMO_MAX_GRAMS || 2000);
}

// The only amounts the product accepts. Anything else is refused before a
// transaction is built, so a bad amount can never reach the chain.
export function validateGrams(g) {
  const n = Number(g);
  if (!WEIGHTS.includes(n)) throw new Error('Choose 0.1 g, 0.5 g or 1 g of gold.');
  return n;
}

// The pipe separates memo fields, so it is stripped from the name; the name is
// capped so a long paste cannot bloat the memo.
export function cleanName(name) {
  const who = String(name || '').replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return who || 'A guest';
}

export function memoFor(name, grams, ref, inrAtGift) {
  const base = `Shagun | ${cleanName(name)} | ${grams}g`;
  const parts = [base];
  if (ref) parts.push(ref);
  // The Coingecko price at the moment of the gift rides along, so a receipt can
  // show what it was worth then next to what it is worth today.
  if (inrAtGift) parts.push(`inr=${Math.round(inrAtGift)}`);
  return parts.join(' | ');
}

export function inrFromMemo(memo) {
  const m = /inr=(\d+)/.exec(String(memo || ''));
  return m ? Number(m[1]) : null;
}

// A receipt exists only for something shaped like a signature; anything else is a
// 404 rather than a page that tries to read the chain.
export function looksLikeSignature(sig) {
  return typeof sig === 'string' && /^[1-9A-HJ-NP-Za-km-z]{43,90}$/.test(sig);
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
      inrAtGift: inrFromMemo(memo),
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
