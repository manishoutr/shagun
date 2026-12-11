# Shagun

Gold-denominated wedding gifts, on Solana, priced by Coingecko.

Built for the **Long Tail: Consumer Apps with Coingecko Data** track (Superteam x Coingecko x Solana).

**Live:** https://shagun-one-gamma.vercel.app · **Demo note:** this runs on the Solana devnet test network with test gold, no real money.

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
sent and offers a retry.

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
- Each guest gets a devnet wallet generated in the browser. `POST /api/guest/init`
  funds it with a little SOL for fees and 5 grams of demo gold, so a guest can try
  the flow without installing anything.
- The gift itself is built and signed **in the browser**: a
  `createTransferCheckedInstruction` from the guest's token account to the couple's,
  plus a memo (`Shagun | <name> | <grams>g`) that carries the guest's name with the
  transfer. The server never holds the guest's key.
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
npm run dev
```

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
| `TREASURY_SECRET` | JSON secret key of the wallet that mints demo gold and funds guests |
| `DEMO_KEY` | Optional. When set, the guest funding endpoint requires the invite link's `?k=` value |
| `DEMO_MAX_GRAMS` | Total demo gold the mint may ever hold, default 250 g |
| `DEMO_INITS_PER_IP` | Guest funding calls allowed per IP per hour, default 8 |

## What the token is, exactly

Shagun gold is a demo token. It is gold **denominated**, not gold backed: it is not
redeemable for physical gold, it is not issued by a vault or a gold issuer, and
nobody owes anyone a gram of metal. The rupee figures in the app are a reference
value computed from the Coingecko gold price, not an offer to buy or sell.

## Demo guard rails

A public demo URL needs some brakes on the funding endpoint, without making the demo
hard to try:

- **Per IP.** 8 guest fundings per hour from one address (`DEMO_INITS_PER_IP`).
- **Per wallet.** A wallet is topped up to 5 g once; repeat calls add nothing.
- **Total supply cap.** The mint may never hold more than `DEMO_MAX_GRAMS` (default
  250 g). The check reads the mint's supply on-chain, so it survives restarts and
  more than one instance.
- **Optional access key.** Set `DEMO_KEY` and the invite link must carry `?k=...`.
  The page passes it through automatically; a bare domain gets a plain message.

## Reading the chain when the public RPC throttles

The free devnet endpoint returns 429 under a burst of reloads, so every chain read
goes through `lib/rpc.js`: retries with exponential backoff and jitter on 429 and
5xx, rotation across the configured endpoint plus public fallbacks, and a cooldown
on a host that just failed. The ledger also keeps its last good read and serves it
with a quiet note rather than an error page. None of this changes what the chain
does; it is read resilience only.

## Tests

```bash
npm test            # offline, no network, four tests
npm run test:devnet # real devnet, four tests, skipped unless RUN_DEVNET=1
```

Offline: an invalid amount is refused, the ledger reconciles against mocked
transaction shapes, the memo carries name and grams, and a wrong or missing access
key is refused when `DEMO_KEY` is set.

Devnet: a gift transfer succeeds, a failing transfer leaves no half gift, double
funding adds nothing, and the ledger reconciles against the real chain. The last
one can fail on a 429 from the public endpoint; that is the network, not the
logic, and it is why the app now retries and rotates endpoints.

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
