// Devnet tests: these touch the real test network. Run with RUN_DEVNET=1.
// They use their own throwaway recipient so they never touch the demo couple's
// ledger.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from '@solana/web3.js';
import * as spl from '@solana/spl-token';

process.loadEnvFile(new URL('../.env.local', import.meta.url).pathname);
const { conn, MINT, TOKEN_2022, treasury, ensureGuest, guestGrams } = await import('../lib/solana.js');
const { parseGifts, sumGifts } = await import('../lib/gift.js');

const run = process.env.RUN_DEVNET === '1' ? test : test.skip;
const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

// A fresh recipient per run, funded with an account but no gold.
async function testRecipient() {
  const owner = Keypair.generate();
  const ata = await spl.getOrCreateAssociatedTokenAccount(conn, treasury(), MINT, owner.publicKey, false, 'confirmed', undefined, TOKEN_2022);
  return { owner, ata: ata.address };
}
const gramsOf = async (ata) => Number((await conn.getTokenAccountBalance(ata)).value.uiAmountString);

async function transfer(kp, grams, name, dest) {
  const from = await spl.getAssociatedTokenAddress(MINT, kp.publicKey, false, TOKEN_2022);
  const tx = new Transaction();
  tx.add(spl.createTransferCheckedInstruction(from, MINT, dest, kp.publicKey, BigInt(Math.round(grams * 1e9)), 9, [], TOKEN_2022));
  tx.add(new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }],
    data: Buffer.from(`Shagun | ${name} | ${grams}g`),
  }));
  return sendAndConfirmTransaction(conn, tx, [kp], { commitment: 'confirmed' });
}

run('a gift transfer succeeds on devnet', async () => {
  const kp = Keypair.generate();
  await ensureGuest(kp.publicKey.toBase58());
  const { ata } = await testRecipient();
  const before = await gramsOf(ata);
  const sig = await transfer(kp, 0.1, 'Test Guest', ata);
  assert.ok(sig);
  assert.equal(Math.round((await gramsOf(ata) - before) * 1e9), Math.round(0.1 * 1e9));
});

run('a failed transfer leaves no half gift behind on devnet', async () => {
  const kp = Keypair.generate();
  await ensureGuest(kp.publicKey.toBase58());
  const { ata } = await testRecipient();
  const before = await gramsOf(ata);
  await assert.rejects(() => transfer(kp, 6, 'Too Much', ata)); // the wallet holds 5 g
  assert.equal(await gramsOf(ata), before);
  assert.equal(await guestGrams(kp.publicKey), 5); // nothing left the guest either
});

run('double funding the same wallet adds nothing on devnet', async () => {
  const kp = Keypair.generate(); // never funded before this test
  const first = await ensureGuest(kp.publicKey.toBase58());
  const second = await ensureGuest(kp.publicKey.toBase58());
  assert.equal(first.fundedGold, true);
  assert.equal(second.fundedGold, false);
  assert.equal(second.fundedSol, false);
  assert.equal(await guestGrams(kp.publicKey), 5);
});

run('the ledger reconciles against the chain on devnet', async () => {
  const kp = Keypair.generate();
  await ensureGuest(kp.publicKey.toBase58());
  const { owner, ata } = await testRecipient();
  await transfer(kp, 0.5, 'Recon One', ata);
  await transfer(kp, 1, 'Recon Two', ata);

  const sigs = await conn.getSignaturesForAddress(ata, { limit: 20 });
  const txs = [];
  for (const s of sigs) {
    if (s.err) continue;
    try {
      const tx = await conn.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
      if (tx) txs.push(tx);
    } catch (e) { /* RPC hiccup: skip, the total check below will catch a gap */ }
  }
  const derived = sumGifts(parseGifts(txs, { couple: owner.publicKey.toBase58(), mint: MINT.toBase58() }));
  assert.equal(Math.round(derived * 1e9), Math.round((await gramsOf(ata)) * 1e9));
});
