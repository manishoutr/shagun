import { MINT, COUPLE, COUPLE_ATA } from '../../../lib/solana';
import { goldPrice } from '../../../lib/price';

export async function GET() {
  let price = null;
  try { price = await goldPrice(); } catch (e) { price = { error: e.message }; }
  return Response.json({
    mint: MINT.toBase58(),
    couple: COUPLE.toBase58(),
    coupleAta: COUPLE_ATA.toBase58(),
    rpc: process.env.SOLANA_RPC || 'https://api.devnet.solana.com',
    price,
  });
}
