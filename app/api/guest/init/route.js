import { ensureDemoGuest } from '../../../../lib/solana.js';
import { keyOk } from '../../../../lib/access.js';

// Prepares the shared demo wallet if it needs it. Costs nothing when it does not,
// so a page reload is free and never uses up a visitor's allowance.
export async function POST(req) {
  try {
    const body = await req.json().catch(() => ({}));
    if (!keyOk(body?.key)) {
      return Response.json({ error: 'This demo link is missing its access key.' }, { status: 403 });
    }
    const out = await ensureDemoGuest();
    return Response.json({ grams: out.grams, shared: true });
  } catch (e) {
    return Response.json({ error: 'The demo could not get its test gold ready. Reload in a moment, or tell the couple.' }, { status: 500 });
  }
}
