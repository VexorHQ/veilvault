# VeilVault — submission pack (draft, not submitted)

BNB Chain Privacy Hackathon, Zama track: Confidential Onchain Finance, 10,000 cUSDT.
Deadline 16 Jan 2027 06:59 WIB. Live: https://vexorhq.github.io/veilvault/?v=29

## One line
Private execution with public settlement proofs: nine confidential desks in one
vault — six proven FHE contracts on BSC testnet compute on ciphertext and open
only the result; three more desks are labelled browser demos, contract next.

## Why this wins the use-case test
Every desk breaks if its data is public: open bids invite collusion, a public stop
invites stop-hunting, a visible block moves the price, a known treasury cap can be
probed, a public balance sheet kills credit privacy, visible votes invite
targeting. Confidentiality is the product, not a feature.

## Proof, not promises
- Auction settled end-to-end on BSC testnet; losing bids never opened, loser refunded.
- Five more FHE desks deployed and run: WickShield, OTC, TreasuryCap, PrivateCredit
  (limit opened as a bucket, collateral not back-computable), PrivateGovernor
  (direction + weight encrypted, 3-voter anonymity minimum), plus VeilVaultCore
  registry/audit log. Hardened v29 redeploy after two security/leakage audit
  rounds (SECURITY.md). Addresses and tx links: README.md.
- Three expansion desks — confidential limit order, yield allocation, invoice
  factoring — labelled browser demos, contract next, never claimed as proven.
- Leakage table and per-desk privacy boundary on every page: what is encrypted,
  what stays public, who can decrypt.
- Privacy page: amount padding buckets, batch timing queue, metadata scrubber,
  preflight — leakage around the ciphertext reduced, remainder stated honestly.

## Video outline (3 minutes, TTS narration allowed)
0:00 Problem: on-chain finance publishes your hand.
0:25 Auction: seal a bid, uniform deposit, settle, losing bids stay sealed. Show BscScan proof.
1:10 WickShield: live candlestick + public book, trigger nowhere on either.
1:45 Ecosystem: OTC, treasury one-bit, bucketed credit limit, sealed governor — one vault, activity feed, plus Limit/Yield/Invoice demos.
2:30 Leakage table, honest limits, why FHE beats commit-reveal and a trusted auctioneer.
2:55 Close: private execution, public settlement proofs.

## X thread draft (Junes posts once)
1/ VeilVault: confidential finance on BNB Chain. Nine desks, one vault: six compute
on ciphertext with @zama_fhe FHE and open only the result. Live demo + BSC testnet proofs below.
2/ Sealed-bid auction: uniform deposit leaks nothing, winner computed on ciphertext,
losing bids sealed forever. Settlement proof on BscScan.
3/ WickShield: a stop-loss nobody can hunt. The trigger never appears on the chart
or the public order book.
4/ Plus private OTC, treasury spend cap (one bit), private credit, sealed governor,
limit/yield/invoice desks — one vault identity, one audit log of outcome hashes, never amounts.
5/ Honest limits in the open: settlement is public,
escrow is abstract units today. Leakage table on the site. Try it: link.

## Honest limits
Settlement assets are abstract units, not yet cUSDT/ERC-7984 escrow. Credit limit stored scaled x100 (FHE
has no division). Browser panels are labelled demo mirrors of the deployed contracts.
No real users yet; liquidity in the demo is simulated and labelled.
