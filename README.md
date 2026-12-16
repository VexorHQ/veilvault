# VeilVault
Confidential finance platform for BNB Chain Privacy Hackathon, Zama track (10,000 cUSDT, deadline 15 Jan 2027).
Private execution with public settlement proofs. Ecosystem of six interconnected desks sharing one vault identity: sealed-bid auction (flagship), WickShield confidential stop-loss, private OTC RFQ, treasury spend cap, private credit vault, private governor.

## Zama gate verified 16 Dec 2026
Zama Protocol live on BNB Smart Chain testnet (announced 15 Dec 2026): encrypted types in Solidity, ERC-7984 confidential tokens, same SDK as Ethereum. Source: zama.org Season 6 post. Submission requires functioning app deployed on BSC testnet, codebase, website demo, docs, 3-minute video, X thread.

## Status (honest)
- Website demo live, judge demo runs without wallet; bid amounts in the browser demo are simulated locally and labelled.
- `contracts/VeilVaultAuction.sol`: real Zama FHE sealed-bid auction (`ZamaBscConfig`, `@fhevm/solidity` 0.14.9). Winner tracked on ciphertext (`FHE.gt`/`FHE.select`), only the result is made publicly decryptable, settlement verifies the KMS proof (`FHE.checkSignatures`), losers refunded, losing bids never opened.
- **Deployed and settled end-to-end on BSC testnet (chain 97), 16 Dec 2026** — see proof below. Reproduce with `contracts/scripts/e2e.mjs`.
- Leakage table is on the site. Losing bids are never opened; settlement and deposit cap are public.

## Run
Open `index.html` or the live site. No build step.

## BSC testnet proof (16 Dec 2026)
Auction `0x56e5f85b8540f792238d3a8186ba0426f24d7751` — two sealed bids (700 vs 1200 abstract units, uniform 0.001 tBNB deposit), winner index 1 at 1200, loser refunded. Full record: `contracts/deployment.json`.
- Deploy: https://testnet.bscscan.com/tx/0x2c9f92dc8bddc51bcf6e4cfae13f535bd129650c10c6cad502d9de522a6946c7
- Seal bid 0: https://testnet.bscscan.com/tx/0x5b48d01a8a56d74a80e8efa7b3a76d86c4081f5d1e240bcbbfca398a6ea09805
- Seal bid 1: https://testnet.bscscan.com/tx/0x3d9a1078b96de3fbe4b7b7a5e8eb37fba0c0b7914c5be639f44008d120df46d1
- Close (result publicly decryptable): https://testnet.bscscan.com/tx/0xead58274241fcd844d19c197447cc1e3af0688518c399f2180dd8f899462c783
- Settle (KMS proof verified on-chain): https://testnet.bscscan.com/tx/0xbd3764087cb01cb6faf2564adad1d35c6d96f7d7813fe7a2f5043d5e388b1986
- Contract: https://testnet.bscscan.com/address/0x56e5f85b8540f792238d3a8186ba0426f24d7751

Build: `forge build` (foundry.toml at repo root). E2E: `cd contracts && npm install && DEPLOYER_KEY=<testnet key> node scripts/e2e.mjs`.
Note: the Zama testnet relayer input-proof step occasionally times out; retrying the encrypt step succeeded (~24s). Deadline in the script defaults to 420s — keep it above encrypt+bid time.

## Ecosystem proof (16 Dec 2026)
`contracts/VeilVaultEcosystem.sol` + `contracts/scripts/ecosystem.mjs`: VeilVaultCore registry/audit log plus five FHE desks deployed and run end-to-end on BSC testnet. Full record: `contracts/ecosystem.json`.
- Core `0x6eea67cde2eaa65b3fe70d1e8d10ba9f2766f3b9` — 5 desks registered, 5 audit entries (outcome hashes only, never amounts)
- WickShield `0x7b30770efee3cc87ef8c1c7f5d22a165a3420505` — trigger 600 sealed, TWAP 590, opened triggered+size 25, trigger never opened
- PrivateOTC `0x570728f756c69f5a429423d453a765b704eb50d0` — size 250 / limit 650 vs 250 / 648, matched 250, limits sealed
- TreasuryCap `0x81acfcd8764304864450acab3fd3ef3f08eac3ef` — cap 50,000, proposal 18,000, one bit: within; cumulative spend stays encrypted
- PrivateCredit `0xcbb2d73c441d9c1bef9c6f11123933d9be0db774` — collateral 10,000, debt 5,000, eligible, borrow limit 7,000 (70% LTV, stored x100)
- PrivateGovernor `0x5ab399ba7d8cc40612141a032aba8dcc8a688822` — sealed direction + weights, totals opened 120 for / 45 against, neither ever opened
Reproduce: `cd contracts && DEPLOYER_KEY=<testnet key> node scripts/ecosystem.mjs` (governor deadline ~300s).
Honest limits: credit limit stored scaled x100 because FHE has no division; settlement assets are abstract units, not yet cUSDT/ERC-7984 escrow.

## Wallet page (v16)
`wallet.html`: connect BSC testnet wallet, public tBNB balance read live from chain
RPC, confidential cUSDT/desk balances sealed by default with owner-only open toggle.
Honest state: no cUSDT escrow yet, so opening shows the sealed state, never an
invented amount. Static check: `node tools/check.mjs`. Submission pack: `SUBMISSION.md`.

## Assets page (v17)
`assets.html`: exchange-style assets overview — estimated balance stays
"Private" while sealed, live BNB/USDT public price (Binance, 15s refresh),
asset list with search + public/confidential filter (tBNB public read from
chain after connect, cUSDT sealed), positions by desk, recent settlement
proof txs, deposit (own address + official testnet faucet) / withdraw /
transfer with honest testnet states. Allocation is labelled not computable
while sealed instead of inventing proportions.
