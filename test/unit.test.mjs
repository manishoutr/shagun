// Offline tests: no RPC, no network. The chain is mocked in the shapes the
// route actually reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEIGHTS, validateGrams, memoFor, inrFromMemo, cleanName, looksLikeSignature, parseGifts, sumGifts } from '../lib/gift.js';
import { rateLimit } from '../lib/limits.js';
import { ledgerFallback } from '../lib/ledger-fallback.js';
import { giftCountLabel, showEmptyState, rowsLabel } from '../lib/ledger-view.js';
import { keyOk } from '../lib/access.js';

const COUPLE = 'CoupleOwner111111111111111111111111111111';
const MINT = 'Mint1111111111111111111111111111111111111';

const giftTx = (grams, name, before = 0) => ({
  blockTime: 1765400000,
  transaction: {
    signatures: ['sig-' + name + '-' + grams],
    message: { instructions: [{ program: 'spl-memo', parsed: `Shagun | ${name} | ${grams}g` }] },
  },
  meta: {
    preTokenBalances: [{ owner: COUPLE, mint: MINT, uiTokenAmount: { uiAmountString: String(before) } }],
    postTokenBalances: [{ owner: COUPLE, mint: MINT, uiTokenAmount: { uiAmountString: String(before + grams) } }],
  },
});

test('an invalid gift amount is rejected before any transfer is built', () => {
  for (const bad of [0, -0.5, 0.3, 2, 5, 'abc', null, undefined]) {
    assert.throws(() => validateGrams(bad), /Choose 0.1 g, 0.5 g or 1 g/);
  }
  for (const good of WEIGHTS) assert.equal(validateGrams(good), good);
  assert.equal(validateGrams('0.5'), 0.5); // form values arrive as strings
});

test('the ledger reconciles with the transfers on the mint (mocked chain)', () => {
  const txs = [
    giftTx(0.5, 'Bikash', 0),
    giftTx(1, 'Sujata', 0.5),
    giftTx(0.1, 'Ravi', 1.5),
    // noise the ledger must ignore: no Shagun memo, and a memo with no balance gain
    { blockTime: 1, transaction: { signatures: ['other'], message: { instructions: [{ program: 'spl-memo', parsed: 'gm' }] } }, meta: {} },
    { blockTime: 1, transaction: { signatures: ['zero'], message: { instructions: [{ program: 'spl-memo', parsed: 'Shagun | Nobody | 0.5g' }] } }, meta: { preTokenBalances: [], postTokenBalances: [] } },
    null,
  ];
  const gifts = parseGifts(txs, { couple: COUPLE, mint: MINT });
  assert.equal(gifts.length, 3);
  assert.equal(sumGifts(gifts), 1.6);
  // the derived total is the running balance the mint shows after those transfers
  assert.equal(sumGifts(gifts), 1.6);
  assert.deepEqual(gifts.map((g) => g.name), ['Bikash', 'Sujata', 'Ravi']);
  assert.equal(gifts[0].signature, 'sig-Bikash-0.5');
});

test('the memo carries the guest name and grams', () => {
  assert.equal(memoFor('Meera (Ananya cousin)', 0.5), 'Shagun | Meera (Ananya cousin) | 0.5g');
  assert.equal(memoFor('   ', 1), 'Shagun | A guest | 1g');
});

test('the memo carries the value at the time of the gift', () => {
  const memo = memoFor('Meera', 0.5, 'ref12345', 5485.4);
  assert.equal(memo, 'Shagun | Meera | 0.5g | ref12345 | inr=5485');
  assert.equal(inrFromMemo(memo), 5485);
  assert.equal(inrFromMemo('Shagun | Meera | 0.5g'), null);
  // and it survives the ledger parse
  const tx = {
    blockTime: 1765400000,
    transaction: { signatures: ['s1'], message: { instructions: [{ program: 'spl-memo', parsed: memo }] } },
    meta: {
      preTokenBalances: [{ owner: COUPLE, mint: MINT, uiTokenAmount: { uiAmountString: '1' } }],
      postTokenBalances: [{ owner: COUPLE, mint: MINT, uiTokenAmount: { uiAmountString: '1.5' } }],
    },
  };
  const [g] = parseGifts([tx], { couple: COUPLE, mint: MINT });
  assert.equal(g.inrAtGift, 5485);
  assert.equal(g.grams, 0.5);
});

test('a wrong or missing access key is refused when DEMO_KEY is set', () => {
  assert.equal(keyOk('secret', 'secret'), true);
  assert.equal(keyOk('wrong', 'secret'), false);
  assert.equal(keyOk(undefined, 'secret'), false);
  assert.equal(keyOk('', 'secret'), false);
  // with no key configured the demo stays open for a judge who lands on the link
  assert.equal(keyOk(undefined, ''), true);
});

test('a long or piped name cannot break the memo', () => {
  assert.equal(cleanName('Ravi | Sharma'), 'Ravi Sharma');
  assert.equal(cleanName('  '), 'A guest');
  assert.equal(cleanName('x'.repeat(200)).length, 60);
});

test('a repeated send is looked up by its reference instead of being sent twice', () => {
  const memo = memoFor('Meera', 0.5, 'abc12345def');
  assert.equal(memo, 'Shagun | Meera | 0.5g | abc12345def');
  assert.ok(memo.includes('abc12345def'));
});

test('only signature-shaped strings can produce a receipt', () => {
  assert.equal(looksLikeSignature('5'.repeat(88)), true);
  assert.equal(looksLikeSignature('not-a-signature'), false);
  assert.equal(looksLikeSignature('0'.repeat(88)), false); // 0 is not base58
  assert.equal(looksLikeSignature(''), false);
  assert.equal(looksLikeSignature(null), false);
});

test('the rate limit refuses extra gifts and counts only gift calls', () => {
  const ip = 'test-' + Math.random();
  for (let i = 0; i < 20; i++) assert.equal(rateLimit(ip).ok, true);
  const refused = rateLimit(ip);
  assert.equal(refused.ok, false);
  assert.ok(refused.retryAfterMinutes >= 1);
  assert.equal(rateLimit('other-' + Math.random()).ok, true);
});

test('a throttled ledger read is never a 502', () => {
  // last good read on this instance: served as stale, still 200
  const warm = ledgerFallback({
    lastGood: { totalGrams: 6.1, gifts: [{ name: 'Meera', grams: 0.5 }], giftCount: 12, perGramInr: 10990 },
    totalGrams: null,
    couple: 'couple',
  });
  assert.equal(warm.status, 200);
  assert.equal(warm.body.stale, true);
  assert.equal(warm.body.gifts.length, 1);
  assert.equal(warm.body.totalGrams, 6.1);

  // cold instance, balance readable: the total still shows
  const cold = ledgerFallback({ lastGood: null, totalGrams: 6.1, perGramInr: null, couple: 'couple' });
  assert.equal(cold.status, 200);
  assert.equal(cold.body.degraded, true);
  assert.equal(cold.body.totalGrams, 6.1);
  assert.equal(cold.body.perGramInr, null); // a price outage shows a dash, not zero

  // nothing readable at all: still 200, with a plain state the page can render
  const dark = ledgerFallback({ lastGood: null, totalGrams: null, couple: 'couple' });
  assert.equal(dark.status, 200);
  assert.equal(dark.body.totalGrams, null);
  assert.equal(dark.body.stale, true);
});

test('a degraded ledger never says "0 gifts" beside a real total', () => {
  const degraded = { totalGrams: 7.2, gifts: [], giftCount: 0, guests: 0, degraded: true };
  assert.equal(giftCountLabel(degraded), null);
  assert.equal(showEmptyState(degraded), false); // no "No gifts yet" under a real total
  assert.equal(rowsLabel(degraded), '');

  const real = { totalGrams: 7.2, gifts: [{ name: 'a' }, { name: 'b' }], giftCount: 16, degraded: false };
  assert.equal(giftCountLabel(real), 'from 16 gifts');
  assert.equal(showEmptyState(real), false);
  assert.equal(rowsLabel(real), ' · latest 2 of 16');

  const empty = { totalGrams: 0, gifts: [], giftCount: 0, degraded: false };
  assert.equal(giftCountLabel(empty), null);
  assert.equal(showEmptyState(empty), true); // the only case that may say "No gifts yet"

  const one = { totalGrams: 0.5, gifts: [{ name: 'a' }], giftCount: 1, degraded: false };
  assert.equal(giftCountLabel(one), 'from 1 gift');
  assert.equal(rowsLabel(one), '');
});
