# Shagun

Gold-denominated wedding gifts, on Solana, priced by Coingecko.

Built for the **Long Tail: Consumer Apps with Coingecko Data** track (Superteam x Coingecko x Solana).

**Live:** https://shagun-one-gamma.vercel.app/?k=shagun-217e8f83 · **Demo note:** this runs on the Solana devnet test network with test gold, no real money.

The demo link carries its access key (`?k=`). Open the bare domain and the app tells
you the link is missing its key, which keeps crawlers and drive-by traffic out of a
shared test wallet.

![Invitation](docs/invite.png)

## The problem

Indian weddings still run on a notebook at the entrance: someone writes down who
gave what in cash. Names are unreadable, cash goes into a bag, and nobody can say
afterwards who gave what. Shagun replaces the envelope with gold that lands in the
couple's own wallet, and replaces the notebook with one live screen.

## What it does

- **The invitation.** A guest opens a link, picks a weight (0.1g, 0.5g, 1g), sees
  what it costs in rupees right now, and types their name.
- **The gift.** One tap moves that weight of gold into the couple's gold account.
  The guest gets a receipt with the transaction and a link to Solana Explorer.
- **The ledger.** The family sees one screen: how many guests, total grams, and the
  reference value of those grams in rupees at today's gold price. It refreshes itself
  as gifts land.

| Invitation | Ledger | Receipt |
| --- | --- | --- |
| ![Invite](docs/invite.png) | ![Ledger](docs/ledger.png) | ![Receipt](docs/receipt.png) |

The failure state is a real state, not an afterthought: the app says nothing was
sent and offers a retry. This is what a bare link with no access key shows.

![Failure state](docs/failure-state.png)

## How the Coingecko API is used

`lib/price.js` calls the Coingecko Pro API on the server:

```
GET https://pro-api.coingecko.com/api/v3/simple/token_price/solana
    ?contract_addresses=5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW
    &vs_currencies=inr,usd
```

- `5GgRA...wSwW` is PAX Gold on Solana, a gold token whose price tracks one troy
  ounce of gold. Using a token price instead of a commodity price means the reference
  is a price that trades on-chain, refreshed continuously.
- One ounce is divided by 31.1034768 to get the rupee price of one gram.
- The result is cached for 30 seconds server-side, so the page is live without
  hammering the API. Every screen that shows rupees reads from this one function.
- The API key stays on the server. It is never sent to the browser.

The ledger multiplies grams by this price on every refresh, so the headline number
moves with the market rather than being a snapshot.

## How Solana is used

- Gold is a **Token-2022** mint (`Shagun Gold`, symbol `XAUg`) with 9 decimals, so
  1 gram = 1_000_000_000 base units. Token-2022 is used because the mint carries its
  own on-chain metadata: the token name and symbol live with the token.
- Guests do not install or hold anything. One **shared demo wallet** holds 5 grams of
  test gold and the devnet SOL for fees; `POST /api/guest/init` tops it up only when a
  balance is short, so a page reload costs nothing.
- The gift is a `createTransferCheckedInstruction` from that shared wallet to the
  couple's token account, plus a memo (`Shagun | <name> | <grams>g`) that carries the
  guest's name with the transfer. `POST /api/gift` builds, signs and sends it, then
  returns the signature for the receipt. The key stays on the server, and it is a
  devnet key for a wallet holding test gold.
- A retry is safe. The page sends a reference with the gift; before sending anything
  again it asks `GET /api/gift?ref=...` whether that reference already landed, and
  shows the receipt instead of giving twice.
- The ledger does not trust a database. `GET /api/ledger` calls
  `getSignaturesForAddress` on the couple's token account, parses each transaction,
  reads the memo and the token balance change, and derives the total. The chain is
  the source of truth; there is no gift table to drift out of sync.
- The receipt page reads the transaction back by signature, so a receipt cannot
  describe a gift that did not happen.

## Run it locally

```bash
npm install
cp .env.example .env.local     # add COINGECKO_API_KEY
# put a funded devnet wallet's secret key in TREASURY_SECRET (devnet SOL is free from a faucet)
node scripts/setup.mjs         # creates the gold mint, the couple's account and the vault
# paste the printed .env.setup block into .env.local
npm run dev                    # then open http://localhost:3000/?k=shagun-217e8f83
```

The invite link needs its access key: `?k=` with `DEMO_KEY`, which defaults to
`shagun-217e8f83` in `lib/access.js`. Set `DEMO_KEY` in the environment to use your
own. Without it the page loads but the gift form refuses with a plain message, by
design.

`scripts/setup.mjs` writes `.env.setup` with the addresses it created (mint, couple
wallet, couple's gold account) and mints 50 grams of demo gold into a vault.

### Environment

See `.env.example`. Everything is server-side:

| Variable | What it is |
| --- | --- |
| `COINGECKO_API_KEY` | Coingecko Pro key, used only in `lib/price.js` |
| `SOLANA_RPC` | RPC endpoint, defaults to devnet |
| `GOLD_MINT` | The Token-2022 gold mint |
| `COUPLE_ADDRESS` / `COUPLE_ATA` | The couple's wallet and gold account |
| `TREASURY_SECRET` | JSON secret key of the wallet that mints demo gold and pays the demo wallet's fees |
| `DEMO_GUEST_SECRET` | JSON secret key of the shared demo wallet that sends each guest's gift |
| `DEMO_KEY` | Access key the invite link must carry (`?k=`). Set in production |
| `DEMO_MAX_GRAMS` | Total demo gold the deployment may mint, default 2000 g |
| `DEMO_GIFTS_PER_IP` | Gifts allowed per IP per hour, default 20 |
| `TREASURY_RESERVE_SOL` | SOL the treasury will not spend on topping up the demo wallet, default 0.004 |

## Why this needs a chain

A UPI transfer and a spreadsheet would move the money. What they cannot do is give
the family a record they cannot quietly edit: every gift is a transfer on Solana with
the guest's name in a memo, so the total the family sees is the total the chain holds,
and any guest can check it on Explorer without trusting the app or the couple. The
same record settles in seconds, during the reception, instead of after the honeymoon,
and it belongs to the couple's wallet rather than to a company's database.

## What the token is, exactly

Shagun gold is a demo token. It is gold **denominated**, not gold backed: it is not
redeemable for physical gold, it is not issued by a vault or a gold issuer, and
nobody owes anyone a gram of metal. The rupee figures in the app are a reference
value computed from the Coingecko gold price, not an offer to buy or sell.

## Demo guard rails

A public demo URL needs some brakes, without making the demo hard to try:

- **Access key.** The invite link carries `?k=...` (`DEMO_KEY`). The page passes it
  through to both endpoints; a bare domain gets a plain message instead of a gift form.
- **Per IP.** 20 gifts per hour from one address (`DEMO_GIFTS_PER_IP`). Only gifts are
  counted, so reloading the page or opening a receipt never uses up the allowance. This
  is a brake, not protection: the counter lives in memory, a cold start or a second
  instance starts empty, and a venue's shared WiFi shares one allowance between every
  guest. The key and the gold budget are the real brakes.
- **One shared wallet.** A gift costs only its network fee (0.000005 SOL), so there is no
  per-guest funding to ration. The wallet is topped up only when it runs low, and never
  past `TREASURY_RESERVE_SOL` (default 0.004): an empty treasury would fail every gift,
  so the top-up stops while it can still say so.
- **Gold budget.** `DEMO_MAX_GRAMS` (default 2000 g) is checked against the mint's
  supply before every mint, so restarts and extra instances cannot mint past it. It is
  a budget, not a consensus rule: two top-ups landing in the same instant can overlap
  by at most one 5 g top-up.

## Reading the chain when the public RPC throttles

The free devnet endpoint returns 429 under a burst of reloads, so every chain read
goes through `lib/rpc.js`: retries with exponential backoff and jitter on 429 and
5xx, rotation across the configured endpoint plus public fallbacks, and a cooldown
on a host that just failed. The ledger also keeps its last good read and serves it
with a quiet note rather than an error page. None of this changes what the chain
does; it is read resilience only.

## Tests

```bash
npm test            # offline, no network, eight tests
npm run test:devnet # real devnet, four tests, skipped unless RUN_DEVNET=1
```

Offline: an invalid amount is refused, the ledger reconciles against mocked
transaction shapes, the memo carries name and grams, a wrong or missing access key is
refused when `DEMO_KEY` is set, a piped or very long name cannot break the memo, a
repeated send is found by its reference, only a signature-shaped string can produce a
receipt, and the rate limit refuses extra gifts while leaving other addresses alone.

Devnet: the shared wallet is prepared once and stays prepared, a gift from it lands in
the couple's gold, a transfer without the Shagun memo is not a receipt, and the ledger
reconciles against the real chain. The chain tests can fail on a 429 from the public
endpoint; that is the network, not the logic, and it is why every read retries with
backoff.

## What is demo-only

This is a devnet build, deliberately:

- Gold is a test token with no value and no redemption. No real money moves anywhere.
- There is no KYC, no fiat on-ramp and no custody: the couple's gold sits in a
  wallet the demo controls.
- A production version would need a regulated gold issuer, a payment rail for the
  guest, and a real key the couple holds.

## Stack

Next.js 15 (App Router), React 19, `@solana/web3.js`, `@solana/spl-token`,
Coingecko Pro API. No database.
