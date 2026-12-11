import { createHash } from 'node:crypto';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, LAMPORTS_PER_SOL, sendAndConfirmTransaction } from '@solana/web3.js';
import * as spl from '@solana/spl-token';
import { withConn } from './rpc.js';
import { memoFor, budget } from './gift.js';

export const GRAM = 10n ** 9n;
export const TOKEN_2022 = spl.TOKEN_2022_PROGRAM_ID;
export const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

// Env is read here, not at import time, so a missing value names itself in a
// plain sentence instead of crashing with a stack trace during the build.
export function env(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set. Add it to the environment and redeploy.`);
  return v;
}
export const mint = () => new PublicKey(env('GOLD_MINT'));
export const couple = () => new PublicKey(env('COUPLE_ADDRESS'));
export const coupleAta = () => new PublicKey(env('COUPLE_ATA'));
export const treasury = () => Keypair.fromSecretKey(new Uint8Array(JSON.parse(env('TREASURY_SECRET'))));
// One shared demo wallet serves every visitor: one account, one rent payment,
// and a gift costs only its network fee. Its key is derived from the treasury
// secret unless DEMO_GUEST_SECRET is set, so the deployment needs no extra env
// value to work.
export function demoGuest() {
  if (process.env.DEMO_GUEST_SECRET) {
    return Keypair.fromSecretKey(new Uint8Array(JSON.parse(process.env.DEMO_GUEST_SECRET)));
  }
  const seed = createHash('sha256').update(`shagun-demo-guest-v1:${env('TREASURY_SECRET')}`).digest();
  return Keypair.fromSeed(new Uint8Array(seed));
}

async function gramsOf(ata) {
  try {
    const bal = await withConn((c) => c.getTokenAccountBalance(ata));
    return Number(bal.value.uiAmountString);
  } catch (e) {
    return 0;
  }
}

export async function coupleGrams() {
  return gramsOf(coupleAta());
}

export async function guestGrams() {
  const ata = await spl.getAssociatedTokenAddress(mint(), demoGuest().publicKey, false, TOKEN_2022);
  return gramsOf(ata);
}

// Keeps the shared demo wallet able to give: an account, a little SOL for fees,
// and 5 g of demo gold. Safe to call on every page load: it only acts when a
// balance is actually short.
export async function ensureDemoGuest() {
  const owner = demoGuest().publicKey;
  const t = treasury();
  const out = { fundedSol: false, fundedGold: false, createdAccount: false };

  // Enough for thousands of gift fees; the wallet is only topped up when it runs
  // low, and never past the treasury reserve: an empty treasury kills every gift,
  // so it stops while it can still say so.
  const sol = await withConn((c) => c.getBalance(owner));
  if (sol < 0.003 * LAMPORTS_PER_SOL) {
    const topUp = Math.round(0.006 * LAMPORTS_PER_SOL);
    const reserve = Math.round(Number(process.env.TREASURY_RESERVE_SOL || 0.004) * LAMPORTS_PER_SOL);
    const tbal = await withConn((c) => c.getBalance(t.publicKey));
    if (tbal - topUp < reserve) {
      throw new Error('The demo is out of test SOL for network fees. Nothing was sent; the ledger still works.');
    }
    await withConn((c) => sendAndConfirmTransaction(c, new Transaction().add(
      SystemProgram.transfer({ fromPubkey: t.publicKey, toPubkey: owner, lamports: topUp })
    ), [t], { commitment: 'confirmed' }));
    out.fundedSol = true;
  }

  const ata = await spl.getAssociatedTokenAddress(mint(), owner, false, TOKEN_2022);
  const exists = await withConn((c) => c.getAccountInfo(ata));
  const account = exists
    ? { address: ata }
    : await withConn((c) => spl.getOrCreateAssociatedTokenAccount(c, t, mint(), owner, false, 'confirmed', undefined, TOKEN_2022));
  if (!exists) out.createdAccount = true;

  const have = await gramsOf(account.address);
  if (have < 5) {
    const m = await withConn((c) => spl.getMint(c, mint(), 'confirmed', TOKEN_2022));
    const room = Math.max(0, budget() - Number(m.supply) / 1e9);
    const add = Math.min(5 - have, room);
    if (add > 0) {
      await withConn((c) => spl.mintTo(c, t, mint(), account.address, t, BigInt(Math.round(add * 1e9)), [], undefined, TOKEN_2022));
      out.fundedGold = true;
    }
  }
  return { ...out, ata: account.address.toBase58(), grams: await gramsOf(account.address) };
}

// Sends a gift from the shared demo wallet to the couple. The guest's name rides
// in a memo so the ledger can attribute the transfer.
export async function sendGift({ name, grams, ref, inrAtGift }) {
  const from = await spl.getAssociatedTokenAddress(mint(), demoGuest().publicKey, false, TOKEN_2022);
  const guest = demoGuest();
  const tx = new Transaction().add(
    new TransactionInstruction({
      keys: [{ pubkey: guest.publicKey, isSigner: true, isWritable: false }],
      programId: MEMO_PROGRAM,
      data: new TextEncoder().encode(memoFor(name, grams, ref, inrAtGift)),
    }),
    spl.createTransferCheckedInstruction(from, mint(), coupleAta(), guest.publicKey, BigInt(Math.round(grams * 1e9)), 9, [], TOKEN_2022)
  );
  const signature = await withConn(async (c) => {
    const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash('confirmed');
    tx.feePayer = guest.publicKey;
    tx.recentBlockhash = blockhash;
    tx.sign(guest);
    const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    await c.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
    return sig;
  });
  return signature;
}
