// VeilVault smallest end-to-end FHE auction on BSC testnet (chain 97).
// Deploy -> fund 2 fresh bidders -> seal encrypted bids (700 vs 1200)
// -> wait deadline -> close (result publicly decryptable, losing bid sealed)
// -> SDK publicDecrypt -> settle with KMS proof (loser refunded).
// Env: DEPLOYER_KEY (seller/funder, testnet only). Prints every tx hash.
import { createPublicClient, createWalletClient, http, parseEther, formatEther } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { readFileSync, writeFileSync } from "node:fs";

const RPC = process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
const DEPOSIT = parseEther("0.0001");
const BIDS = [700n, 1200n]; // abstract units; second bidder must win
const DEADLINE_SECS = Number(process.env.DEADLINE_SECS || 420);

const artifact = JSON.parse(readFileSync(new URL("../out/VeilVaultAuction.sol/VeilVaultAuction.json", import.meta.url)));
const seller = privateKeyToAccount(process.env.DEPLOYER_KEY);
const pub = createPublicClient({ chain: viemBscTestnet, transport: http(RPC) });
const wallet = (account) => createWalletClient({ account, chain: viemBscTestnet, transport: http(RPC) });
const sellerWallet = wallet(seller);

const proof = { chainId: 97, rpc: RPC, seller: seller.address, txs: {} };
const log = (k, v) => { proof.txs[k] = v; console.log(k, v); };
async function send(label, fn) {
  const hash = await fn();
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted ${hash}`);
  log(label, hash);
  return receipt;
}

console.log("seller", seller.address, "balance", formatEther(await pub.getBalance({ address: seller.address })), "tBNB");

// 1. Deploy
const deadline = BigInt(Math.floor(Date.now() / 1000) + DEADLINE_SECS);
const deployHash = await sellerWallet.deployContract({
  abi: artifact.abi, bytecode: artifact.bytecode.object, args: [deadline, DEPOSIT, 5000n],
});
const deployReceipt = await pub.waitForTransactionReceipt({ hash: deployHash });
const auction = deployReceipt.contractAddress;
proof.auction = auction; proof.deadline = Number(deadline);
log("deploy", deployHash);
console.log("auction", auction);

// 2. Fresh bidders, funded with deposit + gas
const bidders = BIDS.map(() => privateKeyToAccount(generatePrivateKey()));
writeFileSync("/tmp/veilvault-bidders.json", JSON.stringify(bidders.map((b) => b.address)));
for (let i = 0; i < bidders.length; i++) {
  await send(`fundBidder${i}`, () => sellerWallet.sendTransaction({ to: bidders[i].address, value: parseEther("0.00025") }));
}

// 3. Encrypt + seal bids via Zama SDK (relayer testnet, no API key)
const chain = { ...bscTestnet, network: RPC };
const config = createConfig({
  chains: [chain], publicClient: pub, walletClient: sellerWallet,
  storage: memoryStorage, relayers: { [chain.id]: node() },
});
const sdk = new ZamaSDK(config);
for (let i = 0; i < bidders.length; i++) {
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ type: "euint64", value: BIDS[i] }],
    contractAddress: auction, userAddress: bidders[i].address,
  });
  await send(`sealBid${i}`, () => wallet(bidders[i]).writeContract({
    address: auction, abi: artifact.abi, functionName: "sealBid",
    args: [encryptedValues[0], inputProof], value: DEPOSIT,
  }));
  console.log(`bidder${i}`, bidders[i].address, "sealed (amount encrypted)");
}
proof.bidders = bidders.map((b) => b.address);

// 4. Wait for deadline, close
const waitMs = Number(deadline) * 1000 - Date.now() + 5000;
if (waitMs > 0) { console.log("waiting", Math.round(waitMs / 1000), "s for deadline"); await new Promise((r) => setTimeout(r, waitMs)); }
await send("close", () => sellerWallet.writeContract({ address: auction, abi: artifact.abi, functionName: "close" }));

// 5. Public decrypt result only (winner index + winning amount)
const [winnerIdxHandle, highestHandle] = await pub.readContract({
  address: auction, abi: artifact.abi, functionName: "resultHandles",
});
const { clearValues, abiEncodedClearValues, decryptionProof } =
  await sdk.decryption.decryptPublicValues([winnerIdxHandle, highestHandle]);
console.log("decrypted winnerIndex", clearValues[winnerIdxHandle], "winningBid", clearValues[highestHandle]);
proof.winnerIndex = String(clearValues[winnerIdxHandle]);
proof.winningBid = String(clearValues[highestHandle]);

// 6. Settle with KMS proof; loser refunded, winner deposit to seller
await send("settle", () => sellerWallet.writeContract({
  address: auction, abi: artifact.abi, functionName: "settle",
  args: [abiEncodedClearValues, decryptionProof],
}));
const [winner, winningBid, settled] = await Promise.all([
  pub.readContract({ address: auction, abi: artifact.abi, functionName: "winner" }),
  pub.readContract({ address: auction, abi: artifact.abi, functionName: "winningBid" }),
  pub.readContract({ address: auction, abi: artifact.abi, functionName: "settled" }),
]);
proof.winner = winner; proof.settled = settled; proof.winningBidOnChain = String(winningBid);
console.log("settled", settled, "winner", winner, "winningBid", winningBid.toString());
await send("claimLoser", () => wallet(bidders[0]).writeContract({ address: auction, abi: artifact.abi, functionName: "claim" }));
await send("claimSeller", () => sellerWallet.writeContract({ address: auction, abi: artifact.abi, functionName: "claim" }));
console.log("loser balance after refund", formatEther(await pub.getBalance({ address: bidders[0].address })), "tBNB");
writeFileSync(new URL("../deployment.json", import.meta.url), JSON.stringify(proof, null, 2));
console.log("PROOF", JSON.stringify(proof, null, 2));
if (!settled || winner.toLowerCase() !== bidders[1].address.toLowerCase() || winningBid !== 1200n) {
  throw new Error("unexpected settlement result");
}

process.exit(0);
