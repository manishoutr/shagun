// Creates a devnet wedding: a gold token, a couple's wallet, and a vault of
// demo gold. Prints the env block to paste into .env.local.
//
//   1. make a devnet keypair and fund it (see README)
//   2. TREASURY_SECRET='[...]' node scripts/setup.mjs
//
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as spl from '@solana/spl-token';
import fs from 'node:fs';

const RPC = process.env.SOLANA_RPC || 'https://api.devnet.solana.com';
const conn = new Connection(RPC, 'confirmed');
const GRAM = 10n ** 9n;

const secret = process.env.TREASURY_SECRET;
if (!secret) {
  console.error('Set TREASURY_SECRET to a funded devnet keypair secret key (JSON array), or run:\n' +
    '  node -e "const{Keypair}=require(\'@solana/web3.js\');const k=Keypair.generate();console.log(JSON.stringify(Array.from(k.secretKey)))"');
  process.exit(1);
}
const treasury = Keypair.fromSecretKey(new Uint8Array(JSON.parse(secret)));
const bal = await conn.getBalance(treasury.publicKey);
console.log('treasury', treasury.publicKey.toBase58(), (bal / LAMPORTS_PER_SOL).toFixed(3), 'SOL');
if (bal < 0.02 * LAMPORTS_PER_SOL) {
  console.error('Treasury needs devnet SOL. Get 0.1 free at https://0tx.io/drip (no account) or https://faucet.solana.com');
  process.exit(1);
}

const couple = Keypair.generate();
const mint = Keypair.generate();
const space = spl.getMintLen([spl.ExtensionType.MetadataPointer]);
const lamports = await conn.getMinimumBalanceForRentExemption(space);
await sendAndConfirmTransaction(conn, new Transaction().add(
  SystemProgram.createAccount({ fromPubkey: treasury.publicKey, newAccountPubkey: mint.publicKey, space, lamports, programId: spl.TOKEN_2022_PROGRAM_ID }),
  spl.createInitializeMetadataPointerInstruction(mint.publicKey, treasury.publicKey, mint.publicKey, spl.TOKEN_2022_PROGRAM_ID),
  spl.createInitializeMintInstruction(mint.publicKey, 9, treasury.publicKey, null, spl.TOKEN_2022_PROGRAM_ID)
), [treasury, mint], { commitment: 'confirmed' });
await spl.tokenMetadataInitializeWithRentTransfer(conn, treasury, mint.publicKey, treasury.publicKey, treasury.publicKey, 'Shagun Gold', 'XAUg', '', [], undefined, spl.TOKEN_2022_PROGRAM_ID);

const vault = await spl.getOrCreateAssociatedTokenAccount(conn, treasury, mint.publicKey, treasury.publicKey, false, 'confirmed', undefined, spl.TOKEN_2022_PROGRAM_ID);
await spl.mintTo(conn, treasury, mint.publicKey, vault.address, treasury, 50n * GRAM, [], undefined, spl.TOKEN_2022_PROGRAM_ID);
const coupleAta = await spl.getOrCreateAssociatedTokenAccount(conn, treasury, mint.publicKey, couple.publicKey, false, 'confirmed', undefined, spl.TOKEN_2022_PROGRAM_ID);

const block = [
  `SOLANA_RPC=${RPC}`,
  `GOLD_MINT=${mint.publicKey.toBase58()}`,
  `COUPLE_ADDRESS=${couple.publicKey.toBase58()}`,
  `COUPLE_ATA=${coupleAta.address.toBase58()}`,
].join('\n');
fs.writeFileSync('.env.setup', block + '\n');
console.log('\nWrote .env.setup:\n' + block);
console.log('\nCouple wallet (demo only, keep this file out of git):', couple.publicKey.toBase58());
console.log('50 grams minted to the vault', vault.address.toBase58());
