import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as spl from '@solana/spl-token';
import { withConn } from './rpc';

export const conn = new Connection(process.env.SOLANA_RPC || 'https://api.devnet.solana.com', 'confirmed');
export const MINT = new PublicKey(process.env.GOLD_MINT);
export const COUPLE = new PublicKey(process.env.COUPLE_ADDRESS);
export const COUPLE_ATA = new PublicKey(process.env.COUPLE_ATA);
export const GRAM = 10n ** 9n;
export const TOKEN_2022 = spl.TOKEN_2022_PROGRAM_ID;

export function treasury() {
  return Keypair.fromSecretKey(new Uint8Array(JSON.parse(process.env.TREASURY_SECRET)));
}

export async function guestGrams(owner) {
  const ata = await spl.getAssociatedTokenAddress(MINT, owner, false, TOKEN_2022);
  try {
    const bal = await withConn((c) => c.getTokenAccountBalance(ata));
    return Number(bal.value.uiAmountString);
  } catch (e) {
    return 0;
  }
}

export async function coupleGrams() {
  try {
    const bal = await withConn((c) => c.getTokenAccountBalance(COUPLE_ATA));
    return Number(bal.value.uiAmountString);
  } catch (e) {
    return 0;
  }
}

// Gives a new guest wallet just enough devnet SOL to pay fees, and 5 grams of
// demo gold to give away. Idempotent: calling it twice tops up nothing.
export async function ensureGuest(address) {
  const owner = new PublicKey(address);
  const t = treasury();

  const bal = await conn.getBalance(owner);
  let fundedSol = false;
  if (bal < 0.003 * LAMPORTS_PER_SOL) {
    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: t.publicKey, toPubkey: owner, lamports: Math.round(0.004 * LAMPORTS_PER_SOL) })
    );
    await sendAndConfirmTransaction(conn, tx, [t], { commitment: 'confirmed' });
    fundedSol = true;
  }

  const ata = await spl.getOrCreateAssociatedTokenAccount(conn, t, MINT, owner, false, 'confirmed', undefined, TOKEN_2022);
  const have = BigInt((await conn.getTokenAccountBalance(ata.address)).value.amount);
  const target = 5n * GRAM;
  let fundedGold = false;
  if (have < target) {
    await spl.mintTo(conn, t, MINT, ata.address, t, target - have, [], undefined, TOKEN_2022);
    fundedGold = true;
  }

  return { ata: ata.address.toBase58(), grams: Number(target) / 1e9, fundedSol, fundedGold };
}
