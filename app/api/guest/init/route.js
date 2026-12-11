import { ensureGuest, guestGrams } from '../../../../lib/solana';
import { clientIp, rateLimit, supplyState } from '../../../../lib/limits';
import { keyOk } from '../../../../lib/access';
import { PublicKey } from '@solana/web3.js';

const GUEST_GRAMS = 5;

export async function POST(req) {
  try {
    const body = await req.json();
    const { address, key } = body || {};
    if (!address) return Response.json({ error: 'address is required' }, { status: 400 });
    new PublicKey(address); // throws on a bad address

    // Optional shared key: set DEMO_KEY to require the invite link's ?k= value.
    if (!keyOk(key)) {
      return Response.json({ error: 'This demo link is missing its access key.' }, { status: 403 });
    }

    const rl = rateLimit(clientIp(req));
    if (!rl.ok) {
      return Response.json(
        { error: `The demo is getting a lot of visitors right now. Try again in about ${rl.retryAfterMinutes} minutes.` },
        { status: 429 }
      );
    }

    const supply = await supplyState();
    const alreadyHas = await guestGrams(new PublicKey(address));
    if (alreadyHas < GUEST_GRAMS && !supply.ok) {
      return Response.json(
        { error: 'The demo has issued all the test gold set aside for it. Nothing was sent.' },
        { status: 503 }
      );
    }

    const out = await ensureGuest(address);
    const grams = await guestGrams(new PublicKey(address));
    return Response.json({ address, grams, supply });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
