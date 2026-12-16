# VeilVault
Confidential finance platform for BNB Chain Privacy Hackathon, Zama track (10,000 cUSDT, deadline 15 Jan 2027).
Private execution with public settlement proofs. Ecosystem of nine interconnected desks sharing one vault identity. Six are proven FHE contracts on BSC testnet: sealed-bid auction (flagship), WickShield confidential stop-loss, private OTC RFQ, treasury spend cap, private credit vault, private governor (direction + weight both encrypted). Three more — confidential limit order, yield allocation, invoice factoring — are labelled browser demos, contract next. Current release: v29 (16 Dec 2026), hardened contracts redeployed; see SECURITY.md.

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
Auction `0x56e5f85b8540f792238d3a8186ba0426f24d7751` — two sealed bids (700 vs 1200 abstract units, uniform 0.001 tBNB deposit), winner index 1 at 1200, loser + seller claimed via pull payments (v29 hardened redeploy). Full record: `contracts/deployment.json`.
- Deploy: https://testnet.bscscan.com/tx/0x346c06008963d65d2812ea30f8d3c7569da9bbf46aa3342919becb2baac854ad
- Seal bid 0: https://testnet.bscscan.com/tx/0x860085d41b872401b208ec9ce1deb7c6a500ed80cd3783f814ab1abc1effbc41
- Seal bid 1: https://testnet.bscscan.com/tx/0xf4e7177b7a9d0fbdbc5ecd60fe8dc9f7da0c1e25c8c6dabe7ce71a87d031b284
- Close (result publicly decryptable): https://testnet.bscscan.com/tx/0xac0cc7ce525c924f6f3061d89e469359c68e119a16920fb0363b05999d08ac23
- Settle (KMS proof verified on-chain): https://testnet.bscscan.com/tx/0x9c37fea0f43f5bbfaa8aff9f28d0e33482253da35b4d10b8408169538cbb6c0e
- Claim loser refund (pull payment): https://testnet.bscscan.com/tx/0x9a26dd4bee7ac368e1935add9b17a1ecc91bc82bebc021b024cefc44b7286731
- Claim seller deposit (pull payment): https://testnet.bscscan.com/tx/0xaae2cc37c4204be8afe1aadc8e7148df6161efc889ccd3012aa463a3399e4846
- Contract: https://testnet.bscscan.com/address/0x56e5f85b8540f792238d3a8186ba0426f24d7751

Build: `forge build` (foundry.toml at repo root). E2E: `cd contracts && npm install && DEPLOYER_KEY=<testnet key> node scripts/e2e.mjs`.
Note: the Zama testnet relayer input-proof step occasionally times out; retrying the encrypt step succeeded (~24s). Deadline in the script defaults to 420s — keep it above encrypt+bid time.

## Ecosystem proof (16 Dec 2026)
`contracts/VeilVaultEcosystem.sol` + `contracts/scripts/ecosystem.mjs`: VeilVaultCore registry/audit log plus five FHE desks deployed and run end-to-end on BSC testnet. Full record: `contracts/ecosystem.json`.
- Core `0x6eea67cde2eaa65b3fe70d1e8d10ba9f2766f3b9` — 5 desks registered, 5 audit entries (outcome hashes only, never amounts)
- WickShield `0x7b30770efee3cc87ef8c1c7f5d22a165a3420505` — trigger 600 sealed, TWAP 590, opened triggered+size 25, trigger never opened
- PrivateOTC `0x570728f756c69f5a429423d453a765b704eb50d0` — size 250 / limit 650 vs 250 / 648, matched 250, limits sealed
- TreasuryCap `0x81acfcd8764304864450acab3fd3ef3f08eac3ef` — cap 50,000, proposal 18,000, one bit: within; cumulative spend stays encrypted
- PrivateCredit `0xcbb2d73c441d9c1bef9c6f11123933d9be0db774` — collateral 10,000, debt 5,000, eligible, opened borrow-limit bucket 5,000 (exact 70% LTV limit stays sealed so collateral cannot be back-computed; stored x100)
- PrivateGovernor `0x5ab399ba7d8cc40612141a032aba8dcc8a688822` — sealed direction + weights, 3 voters, totals opened 150 for / 45 against, individual direction + weight never opened
Reproduce: `cd contracts && DEPLOYER_KEY=<testnet key> node scripts/ecosystem.mjs` (governor deadline ~300s).
Honest limits: credit limit stored scaled x100 because FHE has no division; settlement assets are abstract units, not yet cUSDT/ERC-7984 escrow.

## Pages (v29)
14 pages: Trade (index), Auction, WickShield, OTC, Treasury, Credit, Governor, Limit, Yield, Invoice, Wallet, Assets, Activity, Privacy. Live chart/order book/markets use real Binance public data (WebSocket + REST fallback); every desk page shows its privacy boundary and leakage table.

## Wallet page
`wallet.html`: connect BSC testnet wallet, public tBNB balance read live from chain
RPC, confidential cUSDT/desk balances sealed by default with owner-only open toggle.
Honest state: no cUSDT escrow yet, so opening shows the sealed state, never an
invented amount. Static check: `node tools/check.mjs`. Submission pack: `SUBMISSION.md`.

## Assets page
`assets.html`: exchange-style assets overview — estimated balance stays
"Private" while sealed, live BNB/USDT public price (Binance, 15s refresh),
asset list with search + public/confidential filter (tBNB public read from
chain after connect, cUSDT sealed), positions by desk, recent settlement
proof txs, deposit (own address + official testnet faucet) / withdraw /
transfer with honest testnet states. Allocation is labelled not computable
while sealed instead of inventing proportions.
