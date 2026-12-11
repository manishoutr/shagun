import { ensureDemoGuest, sendGift, coupleAta } from '../../../lib/solana.js';
import { withConn } from '../../../lib/rpc.js';
import { clientIp, rateLimit, supplyState } from '../../../lib/limits.js';
import { keyOk } from '../../../lib/access.js';
import { validateGrams, cleanName, parseGifts, memoFor } from '../../../lib/gift.js';
import { mint } from '../../../lib/solana.js';
import { goldPrice } from '../../../lib/price.js';

export const maxDuration = 60;

// Looks for an earlier attempt carrying the same reference, so a retry after a
// dropped connection returns the gift that already landed instead of sending a
// second one. The signature list carries each transaction's memo, so this is one
// cheap call rather than a read of every recent transaction.
async function findByRef(ref) {
  if (!ref) return null;
  const sigs = await withConn((c) => c.getSignaturesForAddress(coupleAta(), { limit: 50 }));
  const hit = sigs.find((s) => !s.err && typeof s.memo === 'string' && s.memo.includes(ref));
  return hit ? hit.signature : null;
}

export async function GET(req) {
  try {
    const ref = new URL(req.url).searchParams.get('ref');
    const signature = await findByRef(ref);
    return Response.json({ signature });
  } catch (e) {
    return Response.json({ signature: null, error: e.message }, { status: 200 });
  }
}

export async function POST(req) {
  try {
    const body = await req.json().catch(() => ({}));
    if (!keyOk(body?.key)) {
      return Response.json({ error: 'This demo link is missing its access key.' }, { status: 403 });
    }
    let grams;
    try { grams = validateGrams(body?.grams); } catch (e) {
      return Response.json({ error: e.message }, { status: 400 });
    }
    const name = cleanName(body?.name);
    const ref = typeof body?.ref === 'string' && /^[a-z0-9-]{8,40}$/.test(body.ref) ? body.ref : null;

    const already = await findByRef(ref).catch(() => null);
    if (already) return Response.json({ signature: already, grams, name, repeated: true });

    const rl = rateLimit(clientIp(req));
    if (!rl.ok) {
      return Response.json({ error: `The demo is getting a lot of visitors right now. Try again in about ${rl.retryAfterMinutes} minutes.` }, { status: 429 });
    }
    const supply = await supplyState();
    if (!supply.ok) {
      return Response.json({ error: 'The demo has given out all the test gold set aside for it. Nothing was sent.' }, { status: 503 });
    }
    await ensureDemoGuest();
    // The price at the moment of the gift, so the receipt can show both numbers.
    const price = await goldPrice().catch(() => null);
    const inrAtGift = price?.perGramInr ? price.perGramInr * grams : null;
    const signature = await sendGift({ name, grams, ref, inrAtGift });
    return Response.json({ signature, grams, name });
  } catch (e) {
    // A guest cannot act on treasury or RPC wording; say what happened and what to do.
    return Response.json({ error: 'The gift did not go through just now. Nothing was sent. Try again in a moment.' }, { status: 500 });
  }
}
