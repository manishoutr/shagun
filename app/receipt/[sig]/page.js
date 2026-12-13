import { notFound } from 'next/navigation';
import { couple, mint } from '../../../lib/solana.js';
import { withConn } from '../../../lib/rpc.js';
import { goldPrice } from '../../../lib/price.js';
import { parseGifts, looksLikeSignature } from '../../../lib/gift.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const rupees = (n) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n || 0));

// A receipt only exists for a real gift: a signature that is shaped like one, a
// transaction that is on devnet, the Shagun memo, and gold that actually arrived.
export default async function Receipt({ params }) {
  const { sig } = await params;
  if (!looksLikeSignature(sig)) notFound();

  let tx = null;
  try {
    tx = await withConn((c) => c.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 }));
  } catch (e) {
    tx = null;
  }
  if (!tx) notFound();

  const gifts = parseGifts([tx], { couple: couple().toBase58(), mint: mint().toBase58() });
  if (!gifts.length) notFound();
  const gift = gifts[0];

  let perGram = null;
  try { perGram = (await goldPrice()).perGramInr; } catch (e) { /* the transfer is the point */ }

  return (
    <main className="shell">
      <header className="top">
        <h1>Shagun</h1>
        <span>receipt</span>
      </header>

      <section className="card invite">
        <p className="eyebrow">Gift received</p>
        <p className="headline" style={{ textAlign: 'center' }}>{gift.grams.toFixed(3)}g<small>of gold</small></p>
        <div className="rule" />
        <p className="blurb" style={{ textAlign: 'center' }}>
          {gift.name} gave {gift.grams.toFixed(3)} grams to Ananya &amp; Rohan
          {perGram ? `, a reference value of about ${rupees(gift.grams * perGram)} at today's gold price.` : '.'}
        </p>
        {gift.inrAtGift && (
          <p className="worth" style={{ textAlign: 'center' }}>
            worth <strong>{rupees(gift.inrAtGift)}</strong> when it was given
            {perGram ? <> · <strong>{rupees(gift.grams * perGram)}</strong> at today&rsquo;s price</> : null}
          </p>
        )}
      </section>

      <section className="card">
        <p className="eyebrow">Saved on Solana</p>
        <dl className="kv">
          <div><dt>Transaction</dt><dd>{sig.slice(0, 16)}…{sig.slice(-8)}</dd></div>
          <div><dt>Network</dt><dd>Solana devnet</dd></div>
          <div><dt>Demo token</dt><dd>Shagun Gold (XAUg)</dd></div>
          <div><dt>To</dt><dd>{couple().toBase58().slice(0, 8)}…{couple().toBase58().slice(-4)}</dd></div>
        </dl>
        <p className="note">
          <a href={`https://explorer.solana.com/tx/${sig}?cluster=devnet`} target="_blank" rel="noreferrer">
            See the transfer on Solana Explorer ↗
          </a>
        </p>
      </section>

      <p className="footer">
        <a href="/">Give another gift</a> · <a href="/ledger">the family&rsquo;s ledger →</a>
      </p>
      <p className="note" style={{ textAlign: 'center' }}>
        Demo on Solana&rsquo;s test network. Shagun gold is a demo token, not real gold. Price data by{' '}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Coingecko</a>; the reference value is calculated at that gold price.
      </p>
    </main>
  );
}
