// What the ledger answers when the chain cannot be read in time. Kept free of
// chain imports so a test can prove the page never gets a 502 for a slow devnet.
//
// Order: the last good read if this instance has one, otherwise a light answer
// with whatever balance was readable, otherwise a plain message. All three are
// 200: the ledger page always has something to show.
export function ledgerFallback({ lastGood, totalGrams, perGramInr, priceFetchedAt, couple, at }) {
  const fetchedAt = at || new Date().toISOString();
  if (lastGood) {
    return {
      status: 200,
      body: { ...lastGood, stale: true, staleReason: 'the network is busy', cached: false },
    };
  }
  if (totalGrams !== null && totalGrams !== undefined) {
    return {
      status: 200,
      body: {
        totalGrams,
        gifts: [],
        giftCount: 0,
        guests: 0,
        perGramInr: perGramInr ?? null,
        priceFetchedAt: priceFetchedAt ?? null,
        priceUnavailable: !perGramInr,
        couple,
        fetchedAt,
        degraded: true,
        stale: true,
        staleReason: 'the network is busy',
        cached: false,
      },
    };
  }
  return {
    status: 200,
    body: {
      totalGrams: null,
      gifts: [],
      giftCount: 0,
      guests: 0,
      perGramInr: perGramInr ?? null,
      priceFetchedAt: priceFetchedAt ?? null,
      priceUnavailable: !perGramInr,
      couple,
      fetchedAt,
      degraded: true,
      stale: true,
      staleReason: 'the network is busy',
      cached: false,
    },
  };
}
