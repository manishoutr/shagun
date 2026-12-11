const KEY = process.env.COINGECKO_API_KEY;
const MINT = '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW'; // PAX Gold on Solana
const OZ_IN_GRAMS = 31.1034768;
const TTL_MS = 30000;

let cache = { at: 0, body: null };

async function get(url) {
  const res = await fetch(url, {
    headers: { 'x-cg-pro-api-key': KEY, accept: 'application/json' },
    cache: 'no-store',
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { json = { unparsed: text.slice(0, 400) }; }
  return { url, status: res.status, json };
}

export async function GET() {
  const now = Date.now();
  if (cache.body && now - cache.at < TTL_MS) {
    return Response.json({ ...cache.body, cached: true });
  }

  if (!KEY) {
    return Response.json(
      { error: 'COINGECKO_API_KEY is not set on the server, so there is no live reference price to show.' },
      { status: 500 }
    );
  }

  const priceUrl =
    `https://pro-api.coingecko.com/api/v3/simple/token_price/solana` +
    `?contract_addresses=${MINT}&vs_currencies=inr,usd`;
  const poolsUrl =
    `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${MINT}/pools?page=1`;

  try {
    const [price, pools] = await Promise.all([get(priceUrl), get(poolsUrl)]);
    const inr = price.json?.[MINT]?.inr;
    const usd = price.json?.[MINT]?.usd;
    if (typeof inr !== 'number') {
      return Response.json(
        { error: 'Coingecko answered but returned no INR price for the Solana gold token.', upstream: price },
        { status: 502 }
      );
    }

    const poolRows = (pools.json?.data || []).slice(0, 4).map((p) => ({
      name: p.attributes?.name,
      dex: p.relationships?.dex?.data?.id,
      reserve_usd: Number(p.attributes?.reserve_in_usd) || 0,
      volume_24h_usd: Number(p.attributes?.volume_usd?.h24) || 0,
      price_usd: Number(p.attributes?.base_token_price_usd) || 0,
    }));
    const depth = poolRows.reduce((s, p) => s + p.reserve_usd, 0);

    const perGram24 = inr / OZ_IN_GRAMS;
    const body = {
      fetchedAt: new Date().toISOString(),
      perOzInr: inr,
      perOzUsd: usd,
      perGram24: perGram24,
      perGram22: perGram24 * (22 / 24),
      ozInGrams: OZ_IN_GRAMS,
      pools: poolRows,
      depthUsd: depth,
      sources: [
        { label: 'Solana gold token price, in rupees', url: priceUrl, status: price.status },
        { label: 'Live Solana pools behind that price', url: poolsUrl, status: pools.status },
      ],
      raw: { token_price: price.json, pools: { data: (pools.json?.data || []).slice(0, 3) } },
      cached: false,
    };
    cache = { at: now, body };
    return Response.json(body);
  } catch (e) {
    return Response.json({ error: 'Could not reach Coingecko: ' + e.message }, { status: 502 });
  }
}
