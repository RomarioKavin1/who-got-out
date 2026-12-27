// npm run demo: the whole story on Stellar testnet, in the terminal. Needs no account and no setup.
import { fileURLToPath } from "node:url";
import { formatShare, formatXlm, STATEMENTS, toHex } from "../packages/core/src/index.ts";
import { BuybackClient, CHEATS, type Cheat, PracticeCoin, PracticeDeal, Refusal, VoicesClient } from "../packages/core/src/chain/index.ts";
import deployment from "../deployments/testnet.json" with { type: "json" };

const say = ({ text, hash }: { text: string; hash?: string }) =>
  console.log(`  ${text}${hash ? `\n    https://stellar.expert/explorer/testnet/tx/${hash}` : ""}`);

const client = new VoicesClient(deployment.voices.contract);
console.log(`Who Got Out, on Stellar testnet\nVoices contract ${client.contractId}\n\n1. A coin is sold`);
const file = (name: string) => fileURLToPath(new URL(`../apps/web/public/proving/${name}`, import.meta.url));
const files = { wasm: file("semaphore-12.wasm"), zkey: file("semaphore-12.zkey") };
const buyback = new BuybackClient(deployment.buyback.contract);
// Part 6 needs a coin of its own, so get that ready meanwhile.
const asking = PracticeDeal.ask({ voices: client, buyback, files }, { code: "PRACTICE", spend: "100", price: "50" }, () => {}).then(async (a) => {
  await a.joined;
  return a.deal;
});
const coin = await PracticeCoin.create(client, say, files);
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

console.log("\n6. “Would you buy it back from me at half price?”");
console.log(`  Buyback contract ${buyback.contractId}`);
const deal = await asking;
console.log(`  You ask whoever told you to buy: would you pay 50 XLM for 100 coins? (question ${deal.saved.id})`);
say({ text: "They lock 50 XLM, and prove they bought the coin too, but not which buyer they are", hash: (await deal.promise(true)).hash });
const early = await deal.end().then(() => null, (e) => e);
ok &&= early instanceof Refusal;
console.log(`  They try to take it out again: ${early instanceof Refusal ? `refused (${early.reason})` : "NOT REFUSED"}`);
say({ text: "You buy 100 coins for 100 XLM", hash: (await deal.buy()).hash });
say({ text: "You hand the coins over", hash: (await deal.handOver()).hash });
say({ text: "The issuer freezes them", hash: (await deal.freeze()).hash });
say({ text: "You sell anyway, and get 50 XLM", hash: (await deal.sell()).hash });
process.exit(ok ? 0 : 1); // snarkjs leaves worker threads running
