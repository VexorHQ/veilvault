# VeilVault
Confidential finance platform for BNB Chain Privacy Hackathon, Zama track (10,000 cUSDT, deadline 15 Jan 2027).
Private execution with public settlement proofs: sealed-bid auction (flagship), WickShield confidential stop-loss, private OTC RFQ, treasury spend cap.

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
Auction `0xf2ae9589956aa1b52a3236ae7c4f07c83e88831c` — two sealed bids (700 vs 1200 abstract units, uniform 0.001 tBNB deposit), winner index 1 at 1200, loser refunded. Full record: `contracts/deployment.json`.
- Deploy: https://testnet.bscscan.com/tx/0x2c9f92dc8bddc51bcf6e4cfae13f535bd129650c10c6cad502d9de522a6946c7
- Seal bid 0: https://testnet.bscscan.com/tx/0x5b48d01a8a56d74a80e8efa7b3a76d86c4081f5d1e240bcbbfca398a6ea09805
- Seal bid 1: https://testnet.bscscan.com/tx/0x3d9a1078b96de3fbe4b7b7a5e8eb37fba0c0b7914c5be639f44008d120df46d1
- Close (result publicly decryptable): https://testnet.bscscan.com/tx/0xead58274241fcd844d19c197447cc1e3af0688518c399f2180dd8f899462c783
- Settle (KMS proof verified on-chain): https://testnet.bscscan.com/tx/0xbd3764087cb01cb6faf2564adad1d35c6d96f7d7813fe7a2f5043d5e388b1986
- Contract: https://testnet.bscscan.com/address/0xf2ae9589956aa1b52a3236ae7c4f07c83e88831c

Build: `forge build` (foundry.toml at repo root). E2E: `cd contracts && npm install && DEPLOYER_KEY=<testnet key> node scripts/e2e.mjs`.
Note: the Zama testnet relayer input-proof step occasionally times out; retrying the encrypt step succeeded (~24s). Deadline in the script defaults to 420s — keep it above encrypt+bid time.
