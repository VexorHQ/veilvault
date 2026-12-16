// Governor v2: encrypted vote direction + weight, BSC testnet (97).
// Deploys PrivateGovernor v2 against the existing VeilVaultCore,
// re-registers the GOVERNOR desk, casts two sealed ballots
// (for 120 / against 45), closes, tallies with KMS proof.
// Calldata reveals neither direction nor weight. Env: DEPLOYER_KEY.
import { createPublicClient, createWalletClient, http, parseEther, formatEther, keccak256, toBytes } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { readFileSync, writeFileSync } from "node:fs";

const RPC = process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
const eco = JSON.parse(readFileSync(new URL("../ecosystem.json", import.meta.url)));
const coreAddr = eco.desks.core;
const art = (n) => JSON.parse(readFileSync(new URL(`../out/VeilVaultEcosystem.sol/${n}.json`, import.meta.url)));
const deployer = privateKeyToAccount(process.env.DEPLOYER_KEY);
const pub = createPublicClient({ chain: viemBscTestnet, transport: http(RPC) });
const wallet = (a) => createWalletClient({ account: a, chain: viemBscTestnet, transport: http(RPC) });
const dw = wallet(deployer);
const txs = {};
async function send(label, fn) {
  const hash = await fn();
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} reverted ${hash}`);
  txs[label] = hash; console.log(label, hash); return r;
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

console.log("deployer", deployer.address, formatEther(await pub.getBalance({ address: deployer.address })), "tBNB");
const gov = art("PrivateGovernor");
const core = art("VeilVaultCore");
const deadline = BigInt(Math.floor(Date.now() / 1000) + 240);
const r = await send("deploy:governorV2", () => dw.deployContract({
  abi: gov.abi, bytecode: gov.bytecode.object,
  args: [coreAddr, "Fund the confidential grants round", deadline],
}));
const governor = { address: r.contractAddress, abi: gov.abi };
console.log("governorV2", governor.address);
await send("register:GOVERNOR", () => dw.writeContract({
  address: coreAddr, abi: core.abi, functionName: "registerDesk",
  args: [keccak256(toBytes("GOVERNOR")), governor.address],
}));

const peer = privateKeyToAccount(generatePrivateKey());
await send("fundPeer", () => dw.sendTransaction({ to: peer.address, value: parseEther("0.005") }));

const e1 = await enc(governor.address, deployer.address, [{ type: "ebool", value: true }, 120]);
await send("governor:vote1", () => dw.writeContract({
  address: governor.address, abi: gov.abi, functionName: "vote",
  args: [e1.encryptedValues[0], e1.encryptedValues[1], e1.inputProof],
}));
const e2 = await enc(governor.address, peer.address, [{ type: "ebool", value: false }, 45]);
await send("governor:vote2", () => wallet(peer).writeContract({
  address: governor.address, abi: gov.abi, functionName: "vote",
  args: [e2.encryptedValues[0], e2.encryptedValues[1], e2.inputProof],
}));

const waitMs = Number(deadline) * 1000 - Date.now() + 5000;
if (waitMs > 0) { console.log("waiting", Math.round(waitMs / 1000), "s deadline"); await new Promise((res) => setTimeout(res, waitMs)); }
await send("governor:close", () => dw.writeContract({ address: governor.address, abi: gov.abi, functionName: "close" }));
const handles = await pub.readContract({ address: governor.address, abi: gov.abi, functionName: "resultHandles" });
const { clearValues, abiEncodedClearValues, decryptionProof } =
  await sdk.decryption.decryptPublicValues([...handles]);
const forTotal = String(clearValues[handles[0]]);
const againstTotal = String(clearValues[handles[1]]);
console.log("totals", forTotal, againstTotal);
await send("governor:tally", () => dw.writeContract({
  address: governor.address, abi: gov.abi, functionName: "tally",
  args: [abiEncodedClearValues, decryptionProof],
}));

const proof = {
  version: 2, chainId: 97, core: coreAddr, governor: governor.address,
  previousGovernor: eco.desks.governor, peer: peer.address, txs,
  results: { forTotal, againstTotal, directionOpened: false, weightsOpened: false },
};
writeFileSync(new URL("../governor-v2.json", import.meta.url), JSON.stringify(proof, null, 2));
eco.desks.governor = governor.address;
Object.assign(eco.txs, txs);
eco.results.governor = { forTotal, againstTotal, directionSealed: true };
eco.auditCount = String(await pub.readContract({ address: coreAddr, abi: core.abi, functionName: "auditCount" }));
eco.deskCount = String(await pub.readContract({ address: coreAddr, abi: core.abi, functionName: "deskCount" }));
writeFileSync(new URL("../ecosystem.json", import.meta.url), JSON.stringify(eco, null, 2));
console.log("PROOF", JSON.stringify(proof, null, 2));
if (forTotal !== "120" || againstTotal !== "45") throw new Error("unexpected tally");
process.exit(0);
