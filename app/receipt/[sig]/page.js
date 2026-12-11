import { COUPLE, MINT } from '../../../lib/solana';
import { withConn } from '../../../lib/rpc';
import { goldPrice } from '../../../lib/price';

export const dynamic = 'force-dynamic';

const rupees = (n) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n || 0));

export default async function Receipt({ params }) {
  const { sig } = await params;
  let tx = null;
  let error = null;
  try {
    tx = await withConn((c) => c.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 }));
    if (!tx) error = 'This transfer is not on devnet yet. Give it a second, then reload.';
  } catch (e) {
    error = 'Could not read that transaction from devnet just now. Reload in a moment.';
  }

  let name = null;
  let grams = 0;
  if (tx) {
    for (const ix of tx.transaction.message.instructions) {
      if (ix.program === 'spl-memo' && typeof ix.parsed === 'string' && ix.parsed.startsWith('Shagun')) {
        name = ix.parsed.split('|')[1]?.trim();
      }
    }
    const pre = (tx.meta?.preTokenBalances || []).find((b) => b.owner === COUPLE.toBase58() && b.mint === MINT.toBase58());
    const post = (tx.meta?.postTokenBalances || []).find((b) => b.owner === COUPLE.toBase58() && b.mint === MINT.toBase58());
    if (post) grams = Number(post.uiTokenAmount.uiAmountString) - (pre ? Number(pre.uiTokenAmount.uiAmountString) : 0);
  }

  let perGram = 0;
  try { perGram = (await goldPrice()).perGramInr; } catch (e) { /* the transfer is the point */ }

  return (
    <main className="shell">
      <header className="top">
        <h1>Shagun</h1>
        <span>receipt</span>
      </header>

      {error && (
        <section className="card">
          <div className="alert" role="alert">
            <strong>Not showing yet</strong>
            {error}
          </div>
          <p className="note"><a href="/">← back to the invitation</a></p>
        </section>
      )}

      {tx && !error && (
        <>
          <section className="card invite">
            <p className="eyebrow">Gift received</p>
            <p className="headline" style={{ textAlign: 'center' }}>{grams.toFixed(3)}g<small>of gold</small></p>
            <div className="rule" />
            <p className="blurb" style={{ textAlign: 'center' }}>
              {name ? `${name} gave ` : 'A guest gave '}
              {grams.toFixed(3)} grams to Ananya &amp; Rohan
              {perGram ? `, a reference value of about ${rupees(grams * perGram)} at today's gold price.` : '.'}
            </p>
          </section>

          <section className="card">
            <p className="eyebrow">Saved on Solana</p>
            <dl className="kv">
              <div><dt>Transaction</dt><dd>{sig.slice(0, 16)}…{sig.slice(-8)}</dd></div>
              <div><dt>Network</dt><dd>Solana devnet</dd></div>
              <div><dt>Demo token</dt><dd>Shagun Gold (XAUg)</dd></div>
              <div><dt>To</dt><dd>{COUPLE.toBase58().slice(0, 8)}…{COUPLE.toBase58().slice(-4)}</dd></div>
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
            Demo on Solana&rsquo;s test network. Shagun gold is a demo token, not real gold. Reference value from the Coingecko gold price.
          </p>
        </>
      )}
    </main>
  );
}
