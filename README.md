# VeilVault
Confidential finance platform for BNB Chain Privacy Hackathon, Zama track (10,000 cUSDT, deadline 15 Jan 2027).
Private execution with public settlement proofs: sealed-bid auction (flagship), WickShield confidential stop-loss, private OTC RFQ, treasury spend cap.

## Zama gate verified 16 Dec 2026
Zama Protocol live on BNB Smart Chain testnet (announced 15 Dec 2026): encrypted types in Solidity, ERC-7984 confidential tokens, same SDK as Ethereum. Source: zama.org Season 6 post. Submission requires functioning app deployed on BSC testnet, codebase, website demo, docs, 3-minute video, X thread.

## Status (honest)
- Website demo live, judge demo runs without wallet; bid amounts in demo are simulated locally and labelled.
- `contracts/VeilVaultAuction.sol`: uniform-deposit sealed-bid escrow; FHE comparison/decryption authorization integrates @fhevm/solidity at testnet deploy.
- Not yet deployed to BSC testnet — next milestone: smallest encrypted auction end-to-end, then address + tx proof here.
- Leakage table is on the site. Losing bids are never opened; settlement and deposit cap are public.

## Run
Open `index.html` or the live site. No build step.
