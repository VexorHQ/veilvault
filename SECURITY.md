# VeilVault security audit — 16 Dec 2026 (v27)

Scope: all 14 pages, all page scripts, both Solidity files, deploy scripts.
Method: sink/source grep (innerHTML, storage, hash, fetch/WebSocket, wallet
requests), sibling-function access-control review, boundary/overflow review
on every FHE arithmetic path, external-data validation review.

## Fixed in source (v27)

### Contracts
1. **WickShield fake-TWAP (critical):** `check()` was permissionless with a
   caller-supplied TWAP — anyone could force triggered/not-triggered with a
   fabricated price and permanently consume the one-shot check. Now only the
   immutable designated keeper may check, TWAP must be non-zero. (Production
   still needs a real oracle/TWAP source feeding that keeper.)
2. **TreasuryCap desk-bricking (high):** `propose()` was permissionless —
   anyone could consume the one-shot check. Now admin-only, and the desk
   resets for the next proposal cycle after `decide()` (cumulative encrypted
   spend persists).
3. **Auction push-payment DoS (high):** `settle()` pushed refunds; one loser
   (or the seller) rejecting ETH reverted settlement forever and locked all
   deposits. Now pull payments: `claimable` credits + `claim()` with CEI and
   a reentrancy lock.
4. **FHE overflow (high):** credit `collateral*70`, treasury cumulative add,
   and governor weight accumulation could wrap `euint64`. Inputs are now
   capped with `FHE.min` before arithmetic (credit 1e12, treasury 1e15 with
   an explicit bounded-amount bit, governor weight 1e6/voter + 1000-voter cap,
   WickShield/OTC inputs 1e12, auction bid capped by immutable `maxBid`).
5. **First-caller capture (medium):** OTC maker and credit borrower were
   whoever called first. Both are now immutable constructor parameters;
   OTC also gained expiry + maker cancel. Auction seller can no longer bid
   in their own auction.
6. **Registry spoofing (medium):** `registerDesk` could replace an existing
   desk, letting a new contract write audit entries under an old desk id.
   Registration is now write-once; zero core/desk/id rejected. Deadlines
   bounded to 365 days.

### Frontend (all 14 pages)
7. **No CSP (medium):** added a strict Content-Security-Policy meta +
   `referrer: no-referrer` to every page (`script-src 'self'`, connect only
   Binance public API/WS + BSC testnet RPC, `object-src 'none'`). Inline
   font `onload` handlers removed (new `security.js` activates fonts and
   busts framing/clickjacking). External links now `noopener noreferrer`.
8. **Unvalidated external data (low):** Binance klines/depth/markets and RPC
   balance results are now finite/positive/hex validated before rendering;
   order book built with DOM nodes instead of inline-style HTML strings.
9. **Wallet provider trust (low):** account strings validated as EVM
   addresses on connect and on `accountsChanged` in every script.
10. **localStorage hardening (low):** activity/alert loads capped (100/50),
    alert creation capped, receipts length-sanitised before storage.

## Already sound (verified, unchanged)
- The UI never sends transactions, signatures, or approvals — connect only
  requests accounts and switches to BSC testnet (chain 97).
- Stored activity/alerts were already escaped on render; hash routing uses
  an allowlist map; no secrets in the repo (deploy scripts read
  `DEPLOYER_KEY` from env, testnet only); `node_modules`/`out` untracked.
- FHE result opening verifies KMS proofs via `FHE.checkSignatures` on every
  desk; sealed inputs are never made decryptable.

## Remaining honest limits
- **Deployed testnet contracts predate this hardening.** The addresses in
  the proof sections run the pre-v27 bytecode; the fixes above are in source
  and compile (`forge build`), and the deploy scripts are updated, but a
  redeploy + fresh proof run still needs a funded testnet deployer key.
  Do not treat the deployed instances as hardened.
- Settlement is still abstract units — no cUSDT/ERC-7984 escrow yet, so the
  auction winner's bid is not actually collected (only the uniform deposit).
- WickShield keeper is a trusted role until a real TWAP oracle feeds it.
- Governor has no token gating (one address = one capped vote; Sybil-able).
- GitHub Pages cannot set HTTP security headers; CSP is delivered via meta
  (frame-ancestors is ignored in meta, hence the JS frame guard).
- Limit/Yield/Invoice desks are labelled browser demos without contracts.
