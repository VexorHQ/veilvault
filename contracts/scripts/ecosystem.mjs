// VeilVault ecosystem e2e on BSC testnet (chain 97).
// Deploys VeilVaultCore + 5 confidential desks (WickShield, PrivateOTC,
// TreasuryCap, PrivateCredit, PrivateGovernor), registers them under one
// vault identity, then runs each desk end-to-end with real Zama FHE
// encryption: sealed inputs in, KMS-proven result out, secrets never opened.
// Env: DEPLOYER_KEY (testnet only). Writes contracts/ecosystem.json.
import { createPublicClient, createWalletClient, http, parseEther, formatEther, keccak256, toBytes } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { readFileSync, writeFileSync } from "node:fs";

const RPC = process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
const art = (n) => JSON.parse(readFileSync(new URL(`../out/VeilVaultEcosystem.sol/${n}.json`, import.meta.url)));
const deployer = privateKeyToAccount(process.env.DEPLOYER_KEY);
const pub = createPublicClient({ chain: viemBscTestnet, transport: http(RPC) });
const wallet = (a) => createWalletClient({ account: a, chain: viemBscTestnet, transport: http(RPC) });
const dw = wallet(deployer);
const proof = { chainId: 97, rpc: RPC, deployer: deployer.address, desks: {}, txs: {}, results: {} };
const log = (k, v) => { proof.txs[k] = v; console.log(k, v); };
async function send(label, fn) {
  const hash = await fn();
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} reverted ${hash}`);
  log(label, hash); return r;
}
async function deploy(label, name, args) {
  const a = art(name);
  const r = await send(`deploy:${label}`, () => dw.deployContract({ abi: a.abi, bytecode: a.bytecode.object, args }));
  proof.desks[label] = r.contractAddress;
  console.log(label, r.contractAddress);
  return { address: r.contractAddress, abi: a.abi };
}
const chain = { ...bscTestnet, network: RPC };
const sdk = new ZamaSDK(createConfig({
  chains: [chain], publicClient: pub, walletClient: dw,
  storage: memoryStorage, relayers: { [chain.id]: node() },
}));
async function enc(contract, user, values) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await sdk.encrypt({
        values: values.map((v) => (typeof v === "object" ? v : { type: "euint64", value: BigInt(v) })),
        contractAddress: contract, userAddress: user,
      });
    } catch (e) {
      if (attempt >= 3) throw e;
      console.log("encrypt retry", attempt, String(e).slice(0, 120));
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
async function openResult(label, desk, handles) {
  const hs = Array.isArray(handles) ? handles : [handles];
  const { clearValues, abiEncodedClearValues, decryptionProof } =
    await sdk.decryption.decryptPublicValues(hs);
  console.log(label, "decrypted", hs.map((h) => String(clearValues[h])));
  return { clear: hs.map((h) => clearValues[h]), abiEncodedClearValues, decryptionProof };
}

console.log("deployer", deployer.address, formatEther(await pub.getBalance({ address: deployer.address })), "tBNB");

// 1. Core + desks, one vault identity
const core = await deploy("core", "VeilVaultCore", ["VeilVault"]);
const govDeadline = BigInt(Math.floor(Date.now() / 1000) + 300);
const shield = await deploy("wickshield", "WickShield", [core.address, deployer.address]);
const otc = await deploy("otc", "PrivateOTC", [core.address, deployer.address, govDeadline + 3600n]);
const treasury = await deploy("treasury", "TreasuryCap", [core.address]);
const credit = await deploy("credit", "PrivateCredit", [core.address, deployer.address]);
const governor = await deploy("governor", "PrivateGovernor", [core.address, "Fund the confidential grants round", govDeadline]);
for (const [id, d] of [["WICKSHIELD", shield], ["OTC", otc], ["TREASURY", treasury], ["CREDIT", credit], ["GOVERNOR", governor]]) {
  await send(`register:${id}`, () => dw.writeContract({
    address: core.address, abi: core.abi, functionName: "registerDesk",
    args: [keccak256(toBytes(id)), d.address],
  }));
}

// Fresh counterparty (OTC taker + second voter)
const peer = privateKeyToAccount(generatePrivateKey());
const peer2 = privateKeyToAccount(generatePrivateKey());
proof.peer = peer.address;
await send("fundPeer", () => dw.sendTransaction({ to: peer.address, value: parseEther("0.001") }));
await send("fundPeer2", () => dw.sendTransaction({ to: peer2.address, value: parseEther("0.001") }));

// 2. Governor votes first (deadline ticking): for 120 (deployer), against 45 (peer)
{
  const e1 = await enc(governor.address, deployer.address, [{ type: "ebool", value: true }, 120]);
  await send("governor:voteFor", () => dw.writeContract({
    address: governor.address, abi: governor.abi, functionName: "vote",
    args: [e1.encryptedValues[0], e1.encryptedValues[1], e1.inputProof],
  }));
  const e2 = await enc(governor.address, peer.address, [{ type: "ebool", value: false }, 45]);
  await send("governor:voteAgainst", () => wallet(peer).writeContract({
    address: governor.address, abi: governor.abi, functionName: "vote",
    args: [e2.encryptedValues[0], e2.encryptedValues[1], e2.inputProof],
  }));
  // Third voter: contract enforces a minimum anonymity set of 3.
  const e3 = await enc(governor.address, peer2.address, [{ type: "ebool", value: true }, 30]);
  await send("governor:voteFor2", () => wallet(peer2).writeContract({
    address: governor.address, abi: governor.abi, functionName: "vote",
    args: [e3.encryptedValues[0], e3.encryptedValues[1], e3.inputProof],
  }));
}

// 3. WickShield: trigger 600, size 25, public TWAP 590 -> triggered
{
  const e = await enc(shield.address, deployer.address, [600, 25]);
  await send("wickshield:arm", () => dw.writeContract({
    address: shield.address, abi: shield.abi, functionName: "arm",
    args: [e.encryptedValues[0], e.encryptedValues[1], e.inputProof],
  }));
  await send("wickshield:check", () => dw.writeContract({
    address: shield.address, abi: shield.abi, functionName: "check", args: [590n],
  }));
  const handles = await pub.readContract({ address: shield.address, abi: shield.abi, functionName: "resultHandles" });
  const r = await openResult("wickshield", shield, handles);
  await send("wickshield:execute", () => dw.writeContract({
    address: shield.address, abi: shield.abi, functionName: "execute",
    args: [r.abiEncodedClearValues, r.decryptionProof],
  }));
  proof.results.wickshield = { triggered: String(r.clear[0]), size: String(r.clear[1]), triggerOpened: false };
}

// 4. OTC: maker size 250 limit 650; taker size 250 price 648 -> matched
{
  const e1 = await enc(otc.address, deployer.address, [250, 650]);
  await send("otc:quote", () => dw.writeContract({
    address: otc.address, abi: otc.abi, functionName: "quote",
    args: [e1.encryptedValues[0], e1.encryptedValues[1], e1.inputProof],
  }));
  const e2 = await enc(otc.address, peer.address, [250, 648]);
  await send("otc:answer", () => wallet(peer).writeContract({
    address: otc.address, abi: otc.abi, functionName: "answer",
    args: [e2.encryptedValues[0], e2.encryptedValues[1], e2.inputProof],
  }));
  const handles = await pub.readContract({ address: otc.address, abi: otc.abi, functionName: "resultHandles" });
  const r = await openResult("otc", otc, handles);
  await send("otc:settle", () => dw.writeContract({
    address: otc.address, abi: otc.abi, functionName: "settle",
    args: [r.abiEncodedClearValues, r.decryptionProof],
  }));
  proof.results.otc = { matched: String(r.clear[0]), size: String(r.clear[1]) };
}

// 5. Treasury: cap 50000, proposal 18000 -> within (one bit)
{
  const e1 = await enc(treasury.address, deployer.address, [50000]);
  await send("treasury:configure", () => dw.writeContract({
    address: treasury.address, abi: treasury.abi, functionName: "configure",
    args: [e1.encryptedValues[0], e1.inputProof],
  }));
  const e2 = await enc(treasury.address, deployer.address, [18000]);
  await send("treasury:propose", () => dw.writeContract({
    address: treasury.address, abi: treasury.abi, functionName: "propose",
    args: [e2.encryptedValues[0], e2.inputProof],
  }));
  const handle = await pub.readContract({ address: treasury.address, abi: treasury.abi, functionName: "resultHandles" });
  const r = await openResult("treasury", treasury, handle);
  await send("treasury:decide", () => dw.writeContract({
    address: treasury.address, abi: treasury.abi, functionName: "decide",
    args: [r.abiEncodedClearValues, r.decryptionProof],
  }));
  proof.results.treasury = { within: String(r.clear[0]) };
}

// 6. Credit: collateral 10000, debt 5000 -> eligible, limit 7000 (scaled x100)
{
  const e = await enc(credit.address, deployer.address, [10000, 5000]);
  await send("credit:apply", () => dw.writeContract({
    address: credit.address, abi: credit.abi, functionName: "applyForCredit",
    args: [e.encryptedValues[0], e.encryptedValues[1], e.inputProof],
  }));
  const handles = await pub.readContract({ address: credit.address, abi: credit.abi, functionName: "resultHandles" });
  const r = await openResult("credit", credit, handles);
  await send("credit:decide", () => dw.writeContract({
    address: credit.address, abi: credit.abi, functionName: "decide",
    args: [r.abiEncodedClearValues, r.decryptionProof],
  }));
  proof.results.credit = { eligible: String(r.clear[0]), borrowLimitScaled100: String(r.clear[1]) };
}

// 7. Governor close + tally after deadline
{
  const waitMs = Number(govDeadline) * 1000 - Date.now() + 5000;
  if (waitMs > 0) { console.log("waiting", Math.round(waitMs / 1000), "s governor deadline"); await new Promise((r) => setTimeout(r, waitMs)); }
  await send("governor:close", () => dw.writeContract({
    address: governor.address, abi: governor.abi, functionName: "close",
  }));
  const handles = await pub.readContract({ address: governor.address, abi: governor.abi, functionName: "resultHandles" });
  const r = await openResult("governor", governor, handles);
  await send("governor:tally", () => dw.writeContract({
    address: governor.address, abi: governor.abi, functionName: "tally",
    args: [r.abiEncodedClearValues, r.decryptionProof],
  }));
  proof.results.governor = { forTotal: String(r.clear[0]), againstTotal: String(r.clear[1]) };
}

proof.auditCount = String(await pub.readContract({ address: core.address, abi: core.abi, functionName: "auditCount" }));
proof.deskCount = String(await pub.readContract({ address: core.address, abi: core.abi, functionName: "deskCount" }));
console.log("core deskCount", proof.deskCount, "auditCount", proof.auditCount);
writeFileSync(new URL("../ecosystem.json", import.meta.url), JSON.stringify(proof, null, 2));
console.log("PROOF", JSON.stringify(proof, null, 2));

const ok =
  proof.results.wickshield.triggered === "true" && proof.results.wickshield.size === "25" &&
  proof.results.otc.matched === "true" && proof.results.otc.size === "250" &&
  proof.results.treasury.within === "true" &&
  proof.results.credit.eligible === "true" && proof.results.credit.borrowLimitScaled100 === "500000" &&
  proof.results.governor.forTotal === "150" && proof.results.governor.againstTotal === "45";
if (!ok) throw new Error("unexpected ecosystem result");
process.exit(0);
