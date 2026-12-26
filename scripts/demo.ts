// npm run demo: the whole story on Stellar testnet, in the terminal. Needs no account and no setup.
import { fileURLToPath } from "node:url";
import { formatShare, formatXlm, STATEMENTS, toHex } from "../packages/core/src/index.ts";
import { CHEATS, type Cheat, PracticeCoin, VoicesClient } from "../packages/core/src/chain/index.ts";
import deployment from "../deployments/testnet.json" with { type: "json" };

const say = ({ text, hash }: { text: string; hash?: string }) =>
  console.log(`  ${text}${hash ? `\n    https://stellar.expert/explorer/testnet/tx/${hash}` : ""}`);

const client = new VoicesClient(deployment.contract);
console.log(`Who Got Out, on Stellar testnet\nContract ${client.contractId}\n\n1. A coin is sold`);
const file = (name: string) => fileURLToPath(new URL(`../apps/web/public/proving/${name}`, import.meta.url));
const coin = await PracticeCoin.create(client, say, { wasm: file("semaphore-12.wasm"), zkey: file("semaphore-12.zkey") });
const { figures: f } = coin;
console.log(`  ${f.buyers.length} bought, ${formatXlm(f.paid)} XLM paid, ${formatShare(f.back, f.paid)} came back`);

console.log("\n2. Its buyers join");
await coin.publishAndJoin(say);

console.log("\n3. One buyer speaks");
const voice = await coin.speak(1, 1);
say({ text: `“${STATEMENTS[1]}”, proven in ${voice.provingMs} ms`, hash: voice.hash });
console.log(`  Sent by ${voice.from}, which isn't one of the buyers`);

console.log("\n4. Four ways to cheat");
let ok = true;
for (const kind of Object.keys(CHEATS) as Cheat[]) {
  const { hash, refusal } = await coin.cheat(kind);
  ok &&= refusal !== null;
  say({ text: `${CHEATS[kind]}: ${refusal ? `refused (${refusal.reason})` : "FAILED FOR ANOTHER REASON"}`, hash });
}

console.log("\n5. What anyone can now read");
const s = (await client.summary(coin.tree.id))!;
for (const [name, g] of [["Got back under 10%", s.underTen], ["Got back 10% or more", s.tenOrMore]] as const) {
  console.log(`  ${name}: ${g.members} joined, ${g.voices.map((n, i) => `${n} “${Object.values(STATEMENTS)[i]}”`).join(", ")}`);
}
console.log(`  Entry ${toHex(coin.tree.id)}`);
process.exit(ok ? 0 : 1); // snarkjs leaves worker threads running
