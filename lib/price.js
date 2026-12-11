const REF_MINT = '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW'; // PAX Gold on Solana
const OZ_IN_GRAMS = 31.1034768;
let cache = { at: 0, data: null };

export async function goldPrice() {
  const now = Date.now();
  if (cache.data && now - cache.at < 30000) return { ...cache.data, cached: true };

  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error('COINGECKO_API_KEY is not set');
  const url =
    `https://pro-api.coingecko.com/api/v3/simple/token_price/solana` +
    `?contract_addresses=${REF_MINT}&vs_currencies=inr,usd`;
  const res = await fetch(url, { headers: { 'x-cg-pro-api-key': key, accept: 'application/json' }, cache: 'no-store' });
  const json = await res.json();
  const inr = json?.[REF_MINT]?.inr;
  const usd = json?.[REF_MINT]?.usd;
  if (typeof inr !== 'number') throw new Error('Coingecko returned no INR gold price');

  const data = {
    perOzInr: inr,
    perOzUsd: usd,
    perGramInr: inr / OZ_IN_GRAMS,
    ozInGrams: OZ_IN_GRAMS,
    fetchedAt: new Date().toISOString(),
    endpoint: url,
  };
  cache = { at: now, data };
  return { ...data, cached: false };
}
