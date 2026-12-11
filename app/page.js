'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Buffer } from 'buffer';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import * as spl from '@solana/spl-token';

if (typeof globalThis !== 'undefined' && !globalThis.Buffer) globalThis.Buffer = Buffer;

const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
import { WEIGHTS, validateGrams } from '../lib/gift';
const STORE = 'shagun:guest:v1';

const rupees = (n) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n || 0));
const istTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

function friendly(e) {
  const raw = e?.message || '';
  const m = raw.toLowerCase();
  if (m.includes('access key') || m.includes('visitors right now') || m.includes('set aside')) return raw;
  if (m.includes('user rejected') || m.includes('rejected the request')) return 'The wallet did not sign the transfer. Nothing was sent.';
  if (m.includes('insufficient')) return 'Your demo wallet is a little short on devnet SOL for the fee. Wait a moment and try again.';
  if (m.includes('429') || m.includes('too many requests')) return 'Solana devnet is busy right now. Wait a few seconds and try again.';
  if (m.includes('blockhash')) return 'The transfer took too long to sign. Try again.';
  return 'Nothing was sent and no gold left your wallet.';
}

export default function Invite() {
  const router = useRouter();
  const [cfg, setCfg] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [grams, setGrams] = useState(null);
  const [pick, setPick] = useState(0.5);
  const [name, setName] = useState('');
  const [phase, setPhase] = useState('loading');
  const [step, setStep] = useState('');
  const [error, setError] = useState(null);

  async function prepare() {
    setPhase('loading');
    setError(null);
    try {
      const c = await fetch('/api/config').then((r) => r.json());
      if (c.error) throw new Error(c.error);
      setCfg(c);

      const saved = window.localStorage.getItem(STORE);
      const kp = saved ? Keypair.fromSecretKey(new Uint8Array(JSON.parse(saved))) : Keypair.generate();
      if (!saved) window.localStorage.setItem(STORE, JSON.stringify(Array.from(kp.secretKey)));
      setWallet(kp);

      const res = await fetch('/api/guest/init', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          address: kp.publicKey.toBase58(),
          key: new URLSearchParams(window.location.search).get('k') || undefined,
        }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      setGrams(res.grams);
      setPhase('ready');
    } catch (e) {
      setError(friendly(e));
      setPhase('error');
    }
  }

  useEffect(() => { prepare(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function send() {
    if (!cfg || !wallet || phase !== 'ready') return;
    validateGrams(pick); // refuses anything that is not 0.1 g, 0.5 g or 1 g
    setError(null);
    setPhase('sending');
    try {
      setStep('Signing your gift');
      const conn = new Connection(cfg.rpc, 'confirmed');
      const mint = new PublicKey(cfg.mint);
      const coupleAta = new PublicKey(cfg.coupleAta);
      const from = await spl.getAssociatedTokenAddress(mint, wallet.publicKey, false, spl.TOKEN_2022_PROGRAM_ID);

      const tx = new Transaction().add(
        new TransactionInstruction({
          keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: false }],
          programId: MEMO_PROGRAM,
          data: new TextEncoder().encode(`Shagun | ${name.trim() || 'A guest'} | ${pick}g`),
        }),
        spl.createTransferCheckedInstruction(
          from, mint, coupleAta, wallet.publicKey, BigInt(Math.round(pick * 1e9)), 9, [], spl.TOKEN_2022_PROGRAM_ID
        )
      );
      tx.feePayer = wallet.publicKey;
      tx.recentBlockhash = (await conn.getLatestBlockhash('confirmed')).blockhash;
      tx.sign(wallet);

      setStep('Sending to the couple');
      const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
      await conn.confirmTransaction(sig, 'confirmed');
      router.push(`/receipt/${sig}`);
    } catch (e) {
      setError(friendly(e));
      setPhase('ready');
    }
  }

  const perGram = cfg?.price?.perGramInr || 0;

  return (
    <main className="shell">
      <header className="top">
        <h1>Shagun</h1>
        <span>gold, in grams</span>
      </header>

      <section className="card invite">
        <p className="eyebrow">You are invited</p>
        <h2 className="names">Ananya &amp; Rohan</h2>
        <p className="when">12 February 2027 · Bhubaneswar</p>
        <div className="rule" />
        <p className="blurb">
          Instead of an envelope of cash, give them gold. Pick a weight and it lands in their wedding gold
          before the reception ends.
        </p>
      </section>

      <section className="card">
        <p className="eyebrow" style={{ marginBottom: 12 }}>Choose your shagun</p>

        {phase === 'loading' ? (
          <div aria-live="polite" aria-busy="true">
            <div className="skeleton" style={{ height: 74, borderRadius: 14 }} />
            <div className="skeleton sk-line" style={{ marginTop: 22, width: '45%' }} />
            <div className="skeleton" style={{ height: 46, borderRadius: 12, marginTop: 8 }} />
            <p className="note" style={{ textAlign: 'center' }}>Preparing your demo wallet…</p>
          </div>
        ) : (
          <>
            <div className="weights" role="group" aria-label="Weight of gold">
              {WEIGHTS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className="weight"
                  aria-pressed={pick === g}
                  onClick={() => setPick(g)}
                >
                  <span className="g">{g}g</span>
                  <span className="r">{rupees(g * perGram)}</span>
                </button>
              ))}
            </div>

            <label className="field-label" htmlFor="guest-name">Your name, so they know who to thank</label>
            <input
              id="guest-name"
              type="text"
              autoComplete="name"
              placeholder="Ananya's cousin from Cuttack"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <button className="send" onClick={send} disabled={phase !== 'ready'}>
              {phase === 'sending' ? (<><span className="spin" aria-hidden="true" />{step}</>) : `Send ${pick}g of gold`}
            </button>

            {error && (
              <div className="alert" role="alert">
                <strong>That did not go through</strong>
                {error}
                <button className="link-btn" onClick={phase === 'error' ? prepare : send}>
                  {phase === 'error' ? 'Try again' : 'Send it again'}
                </button>
              </div>
            )}

            <div className="stats">
              <div>
                <span className="k">Your gold</span>
                <span className="v">{grams === null ? '—' : grams.toFixed(3) + 'g'}</span>
              </div>
              <div>
                <span className="k">Gold price</span>
                <span className="v">{perGram ? rupees(perGram) + '/g' : '—'}</span>
              </div>
              <div>
                <span className="k">The couple</span>
                <span className="v"><a href="/ledger">ledger →</a></span>
              </div>
            </div>
          </>
        )}

        <p className="note">
          Demo on Solana&rsquo;s test network. Shagun gold is a demo token, not real gold and not redeemable for gold; the rupee
          figures are a reference value at the Coingecko gold price
          {cfg?.price?.fetchedAt ? `, fetched ${istTime(cfg.price.fetchedAt)} IST.` : '.'}
        </p>
      </section>

      <p className="footer">A wedding gift that settles in seconds, not after the honeymoon.</p>
    </main>
  );
}
