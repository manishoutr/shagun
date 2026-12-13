'use client';

import { useEffect, useState, useCallback } from 'react';
import { giftCountLabel, showEmptyState, rowsLabel } from '../../lib/ledger-view.js';

const rupees = (n) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n || 0));
const istTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

export default function Ledger() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await fetch('/api/ledger').then((r) => r.json());
      if (d.error) throw new Error(d.error);
      setData(d);
      setError(null);
    } catch (e) {
      setError('Could not read the ledger just now. It is read live from Solana, so this is usually temporary.');
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const grams = data?.totalGrams ?? 0;
  const perGram = data?.perGramInr ?? null;

  return (
    <main className="shell">
      <header className="top">
        <h1>Shagun</h1>
        <span>the family&rsquo;s view</span>
      </header>

      <section className="card">
        <p className="eyebrow">Ananya &amp; Rohan&rsquo;s wedding gold</p>

        {!data && !error && (
          <div aria-busy="true" aria-live="polite">
            <div className="skeleton sk-big" />
            <div className="skeleton sk-line" style={{ width: '70%' }} />
            <div className="skeleton sk-line" style={{ width: '40%' }} />
            <p className="note">Reading the chain…</p>
          </div>
        )}

        {error && (
          <div className="alert" role="alert">
            <strong>Not loading</strong>
            {error}
            <button className="link-btn" onClick={load}>Try again</button>
          </div>
        )}

        {data && (
          <>
            <p className="headline">
              {grams.toFixed(3)}g
              {giftCountLabel(data)
                ? <small>{giftCountLabel(data)}</small>
                : <small>in the couple&rsquo;s gold</small>}
            </p>
            <p className="worth">
              {perGram === null
                ? <>reference value <strong>—</strong> · gold price unavailable right now</>
                : <>reference value <strong>{rupees(grams * perGram)}</strong> at today’s price</>}
            </p>
            <p className="live">
              <span className="dot" aria-hidden="true" />
              {data.stale ? 'last known state · devnet is busy right now, this will refresh itself' : 'live'} · price data by{' '}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Coingecko</a>{data.priceFetchedAt ? `, fetched ${istTime(data.priceFetchedAt)} IST` : ''}
            </p>
            {data.degraded && (
              <p className="note" style={{ marginTop: 8 }}>
                The chain is slow to answer this second. The total above is read straight from the
                couple&rsquo;s gold account; the gift list will be back on the next refresh.
              </p>
            )}
            <p className="wallet-line">
              couple&rsquo;s wallet {data.couple.slice(0, 8)}…{data.couple.slice(-4)} · balances read from Solana devnet
            </p>
          </>
        )}
      </section>

      <section className="card">
        <p className="eyebrow">Who gave what{rowsLabel(data)}</p>
        {!data && !error && <div className="skeleton sk-line" style={{ width: '80%' }} />}
        {showEmptyState(data) && (
          <p className="note" style={{ margin: 0 }}>No gifts yet. Be the first.</p>
        )}
        {data && data.degraded && (
          <p className="note" style={{ margin: 0 }}>
            The gift list is not loading this second. Nothing above is wrong; it is just quiet.
          </p>
        )}
        <ul className="gifts">
          {(data?.gifts || []).map((g) => (
            <li className="gift" key={g.signature}>
              <span className="who">{g.name}</span>
              <span className="what">{g.grams.toFixed(3)}g</span>
              <span className="meta">
                <span>
                  {perGram === null ? '—' : rupees(g.grams * perGram)}
                  {g.inrAtGift ? <em className="then"> · {rupees(g.inrAtGift)} then</em> : null}
                </span>
                <a href={`/receipt/${g.signature}`}>receipt →</a>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="footer"><a href="/">← back to the invitation</a></p>
      <p className="note" style={{ textAlign: 'center' }}>
        Demo on Solana&rsquo;s test network. Shagun gold is a demo token, not real gold. Price data by{' '}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Coingecko</a>; the reference value is calculated at that gold price.
      </p>
    </main>
  );
}
