import { mint, couple, coupleAta } from '../../../lib/solana.js';
import { goldPrice } from '../../../lib/price.js';

export async function GET() {
  let price = null;
  try { price = await goldPrice(); } catch (e) { price = { error: e.message }; }
  try {
    return Response.json({
      mint: mint().toBase58(),
      couple: couple().toBase58(),
      coupleAta: coupleAta().toBase58(),
      price,
    });
  } catch (e) {
    // A missing setting names itself instead of failing the page with a stack trace.
    return Response.json({ error: e.message }, { status: 500 });
  }
}
