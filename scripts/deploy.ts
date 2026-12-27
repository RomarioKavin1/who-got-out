// npm run deploy: puts both contracts on testnet and records them in deployments/testnet.json. A new
// test account pays, and nobody can change the contracts afterwards, including that account.
// Run `npm run build:contract` first. Every buyer list then has to be published again:
// `npm run entries -- --publish`. With `-- buyback`, only that contract is replaced.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Address, Asset, Keypair, Operation, scValToNative, xdr } from "@stellar/stellar-sdk";
import { toHex } from "../packages/core/src/index.ts";
import { ContractClient, keypairSigner, TESTNET } from "../packages/core/src/chain/index.ts";

const NATIVE = Asset.native().contractId(TESTNET.passphrase);
const client = new ContractClient(NATIVE); // any contract: this only sends
const payer = Keypair.random();
const signer = keypairSigner(payer);
await client.fund(payer.publicKey());

async function deploy(name: string, constructorArgs: xdr.ScVal[] = []) {
  const wasm = readFileSync(new URL(`../contracts/wasm/${name}.wasm`, import.meta.url));
  const uploaded = await client.send(Operation.uploadContractWasm({ wasm }), signer);
  const wasmHash = scValToNative(uploaded.value!) as Uint8Array;
  const created = await client.send(
    Operation.createCustomContract({ address: new Address(payer.publicKey()), wasmHash, salt: randomBytes(32), constructorArgs }),
    signer,
  );
  const contract = scValToNative(created.value!) as string;
  console.log(`${name}: ${contract}`);
  return { contract, wasmHash: toHex(wasmHash), transaction: created.hash };
}

const file = new URL("../deployments/testnet.json", import.meta.url);
const voices = process.argv.includes("buyback") ? JSON.parse(readFileSync(file, "utf8")).voices : await deploy("voices");
const buyback = await deploy("buyback", [NATIVE, voices.contract].map((a) => new Address(a).toScVal()));
const deployed = new Date().toISOString().slice(0, 10);
writeFileSync(file, `${JSON.stringify({ network: "testnet", deployed, voices, buyback }, null, 2)}\n`);
