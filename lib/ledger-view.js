// What the ledger page is allowed to say about the count. A degraded read knows
// the total from the account balance but not how many gifts made it, so it must
// never print "0 gifts" or "No gifts yet" next to a real total.
export function giftCountLabel(data) {
  if (!data || data.degraded) return null;
  const n = Number(data.giftCount ?? data.guests ?? 0);
  if (!Number.isFinite(n) || n <= 0) return null;
  return `from ${n} ${n === 1 ? 'gift' : 'gifts'}`;
}

export function showEmptyState(data) {
  return !!data && !data.degraded && Array.isArray(data.gifts) && data.gifts.length === 0;
}

export function rowsLabel(data) {
  if (!data || data.degraded) return '';
  const shown = Array.isArray(data.gifts) ? data.gifts.length : 0;
  const total = Number(data.giftCount ?? data.guests ?? 0);
  if (!shown || total <= shown) return '';
  return ` · latest ${shown} of ${total}`;
}
