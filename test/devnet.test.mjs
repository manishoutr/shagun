// Devnet tests: these touch the real test network. Run with RUN_DEVNET=1.
import test from 'node:test';
import assert from 'node:assert/strict';

process.loadEnvFile(new URL('../.env.local', import.meta.url).pathname);
const { ensureDemoGuest, sendGift, coupleGrams, coupleAta, mint, treasury, TOKEN_2022, env } = await import('../lib/solana.js');
const { withConn, parsedTransactions } = await import('../lib/rpc.js');
const { parseGifts, sumGifts, memoFor } = await import('../lib/gift.js');
const spl = await import('@solana/spl-token');

const run = process.env.RUN_DEVNET === '1' ? test : test.skip;

run('the shared demo wallet is prepared once and stays prepared', async () => {
  const first = await ensureDemoGuest();
  const second = await ensureDemoGuest();
  assert.equal(second.fundedGold, false);
  assert.equal(second.fundedSol, false);
  assert.equal(second.createdAccount, false);
  assert.equal(second.grams, first.grams);
  assert.ok(second.grams >= 1);
});

run('a gift from the shared wallet lands in the couple gold', async () => {
  const before = await coupleGrams();
  const sig = await sendGift({ name: 'Devnet Guest', grams: 0.1, ref: 'devtest' + Date.now() });
  assert.ok(sig);
  const after = await coupleGrams();
  assert.equal(Math.round((after - before) * 1e9), Math.round(0.1 * 1e9));

  const tx = await withConn((c) => c.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 }));
  const gifts = parseGifts([tx], { couple: env('COUPLE_ADDRESS'), mint: env('GOLD_MINT') });
  assert.equal(gifts.length, 1);
  assert.equal(gifts[0].name, 'Devnet Guest');
  assert.equal(Math.round(gifts[0].grams * 1e9), Math.round(0.1 * 1e9));
});

run('a transfer without the Shagun memo is not a receipt', async () => {
  const t = treasury();
  const from = await spl.getAssociatedTokenAddress(mint(), t.publicKey, false, TOKEN_2022);
  const sig = await withConn(async (c) => {
    const tx = new (await import('@solana/web3.js')).Transaction().add(
      spl.createTransferCheckedInstruction(from, mint(), coupleAta(), t.publicKey, 1n, 9, [], TOKEN_2022)
    );
    const { blockhash } = await c.getLatestBlockhash('confirmed');
    tx.feePayer = t.publicKey;
    tx.recentBlockhash = blockhash;
    tx.sign(t);
    const s = await c.sendRawTransaction(tx.serialize(), { skipPreflight: true });
    await new Promise((r) => setTimeout(r, 4000));
    return s;
  });
  const tx = await withConn((c) => c.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 }));
  assert.equal(parseGifts([tx], { couple: env('COUPLE_ADDRESS'), mint: env('GOLD_MINT') }).length, 0);
});

run('the ledger reconciles against the chain on devnet', async () => {
  const sigs = await withConn((c) => c.getSignaturesForAddress(coupleAta(), { limit: 60 }));
  const good = sigs.filter((s) => !s.err).map((s) => s.signature);
  const txs = await parsedTransactions(good);
  const derived = sumGifts(parseGifts(txs, { couple: env('COUPLE_ADDRESS'), mint: env('GOLD_MINT') }));
  const onchain = await coupleGrams();
  // the couple account also holds any transfer sent without a memo, so derived
  // must never exceed the chain balance, and should match it when every arrival
  // carried the memo
  assert.ok(derived <= onchain + 1e-9, `derived ${derived} > chain ${onchain}`);
  assert.ok(onchain - derived < 0.05, `gap ${onchain - derived} g`);
});

void memoFor;
