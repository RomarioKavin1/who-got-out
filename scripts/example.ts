// npm run example: makes the crowd on the front page. Sells a test coin to 40 buyers on testnet, lets
// one of them speak, and saves what anyone can read about it in data/example.json. The speaker is
// picked at random and not recorded, so nobody knows who it was, including us.
import { randomInt } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type BuyerRow, type Statement, toHex } from "../packages/core/src/index.ts";
import { PracticeCoin, VoicesClient } from "../packages/core/src/chain/index.ts";
import deployment from "../deployments/testnet.json" with { type: "json" };

const SPEND = Array.from({ length: 40 }, () => `${40 + Math.round(360 * (randomInt(1000) / 1000) ** 2)}`);
const STATEMENT: Statement = 1;

const client = new VoicesClient(deployment.voices.contract);
const file = (name: string) => fileURLToPath(new URL(`../apps/web/public/proving/${name}`, import.meta.url));
const say = ({ text }: { text: string }) => console.log(text);
const coin = await PracticeCoin.create(client, say, { wasm: file("semaphore-12.wasm"), zkey: file("semaphore-12.zkey") }, { spend: SPEND });
await coin.publishAndJoin(say);
const group = coin.buyers.flatMap((b, i) => (b.underTen ? [i] : []));
const { hash, from } = await coin.speak(group[randomInt(group.length)]!, STATEMENT);

const example = {
  code: coin.asset.code,
  issuer: coin.asset.issuer,
  range: coin.range,
  entry: toHex(coin.tree.id),
  buyers: coin.figures.buyers.map((b): BuyerRow => [b.account, `${b.paid}`, `${b.back}`]),
  voice: { statement: STATEMENT, underTen: true, hash, from },
};
writeFileSync(new URL("../data/example.json", import.meta.url), `${JSON.stringify(example, null, 1)}\n`);
console.log(`One of ${group.length} buyers who got back under 10% spoke: ${hash}`);
process.exit(0); // snarkjs leaves worker threads running
