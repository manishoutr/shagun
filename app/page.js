'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { WEIGHTS, validateGrams } from '../lib/gift.js';

const PENDING = 'shagun:pending:v1';

const rupees = (n) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n || 0));
const istTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const key = () => new URLSearchParams(window.location.search).get('k') || undefined;
const newRef = () =>
  (globalThis.crypto?.randomUUID?.() || `ref-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`).replace(/[^a-z0-9-]/gi, '').toLowerCase();

function friendly(e) {
  const raw = e?.message || '';
  const m = raw.toLowerCase();
  if (m.includes('access key') || m.includes('visitors right now') || m.includes('set aside') || m.includes('choose 0.1')) return raw;
  if (m.includes('429') || m.includes('too many requests')) return 'Solana devnet is busy right now. Wait a few seconds and try again.';
  if (m.includes('blockhash')) return 'The transfer took too long to send. Try again.';
  return 'Nothing was sent and no gold left the demo wallet.';
}

export default function Invite() {
  const router = useRouter();
  const [cfg, setCfg] = useState(null);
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

      const res = await fetch('/api/guest/init', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: key() }),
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
    if (!cfg || phase !== 'ready') return;
    validateGrams(pick); // refuses anything that is not 0.1 g, 0.5 g or 1 g
    setError(null);
    setPhase('sending');
    const ref = newRef();
    try {
      window.localStorage.setItem(PENDING, JSON.stringify({ ref, name, grams: pick }));
    } catch (e) { /* private mode: the retry check just cannot help */ }
    try {
      setStep('Sending to the couple');
      const res = await fetch('/api/gift', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, grams: pick, key: key(), ref }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      window.localStorage.removeItem(PENDING);
      router.push(`/receipt/${res.signature}`);
    } catch (e) {
      setError(friendly(e));
      setPhase('ready');
    }
  }

  // A failed send may still have landed. Look the reference up before sending
  // anything else, so a retry never gives twice.
  async function retry() {
    setPhase('sending');
    setStep('Checking whether your gift went through');
    try {
      const saved = JSON.parse(window.localStorage.getItem(PENDING) || 'null');
      if (saved?.ref) {
        const found = await fetch(`/api/gift?ref=${encodeURIComponent(saved.ref)}`).then((r) => r.json());
        if (found?.signature) {
          window.localStorage.removeItem(PENDING);
          router.push(`/receipt/${found.signature}`);
          return;
        }
      }
    } catch (e) { /* fall through to a fresh send */ }
    setPhase('ready');
    send();
  }

  const perGram = cfg?.price?.perGramInr || null;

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
            <p className="note" style={{ textAlign: 'center' }}>Getting the demo gold ready…</p>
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
                  <span className="r">{perGram === null ? '—' : rupees(g * perGram)}</span>
                </button>
              ))}
            </div>

            <label className="field-label" htmlFor="guest-name">Your name, so they know who to thank</label>
            <input
              id="guest-name"
              type="text"
              autoComplete="name"
              maxLength={60}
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
                <button className="link-btn" onClick={phase === 'error' ? prepare : retry}>
                  {phase === 'error' ? 'Try again' : 'Check and send again'}
                </button>
              </div>
            )}

            <div className="stats">
              <div>
                <span className="k">Gold price</span>
                <span className="v">{perGram === null ? '—' : rupees(perGram) + '/g'}</span>
              </div>
              <div>
                <span className="k">Demo gold left</span>
                <span className="v">{grams === null ? '—' : grams.toFixed(1) + 'g'}</span>
              </div>
              <div>
                <span className="k">The couple</span>
                <span className="v"><a href="/ledger">ledger →</a></span>
              </div>
            </div>
          </>
        )}

        <p className="note">
          Demo on Solana&rsquo;s test network. Shagun gold is a demo token, not real gold and not redeemable for gold.{' '}
          Price data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Coingecko</a>
          {cfg?.price?.fetchedAt ? `, fetched ${istTime(cfg.price.fetchedAt)} IST.` : '.'}{' '}
          The rupee figures are a reference value at that gold price.
        </p>
      </section>

      <p className="footer">A wedding gift that settles in seconds, not after the honeymoon.</p>
    </main>
  );
}
