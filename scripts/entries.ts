// npm run entries: rebuilds every buyer list in data/coins.json from raw mainnet trades and checks it
// against the testnet contract. With --publish, lists that aren't there yet are published. Anyone can do
// that, so a new test account pays, unless STELLAR_SECRET names one.
import { Keypair } from "@stellar/stellar-sdk";
import { buildBuyerTree, fetchTrades, type Snapshot, tally, toHex } from "../packages/core/src/index.ts";
import { keypairSigner, VoicesClient } from "../packages/core/src/chain/index.ts";
import coins from "../data/coins.json" with { type: "json" };
import deployment from "../deployments/testnet.json" with { type: "json" };

const publish = process.argv.includes("--publish");
const client = new VoicesClient(deployment.voices.contract);
const secret = process.env.STELLAR_SECRET;
const payer = secret ? Keypair.fromSecret(secret) : Keypair.random();
if (publish && !secret) await client.fund(payer.publicKey());
const signer = publish ? keypairSigner(payer) : null;

const count = { matches: 0, published: 0, missing: 0, wrong: 0 };
let sending: Promise<unknown> = Promise.resolve(); // one paying account, so one transaction at a time

async function check(coin: Snapshot) {
  const { trades } = await fetchTrades(coin, { range: coin.range });
  const tree = buildBuyerTree(coin, coin.range, tally(trades).buyers);
  if (toHex(tree.id) !== coin.entry) {
    count.wrong++;
    return console.log(`${coin.code}: data/coins.json doesn't match the trades`);
  }
  // The id is a hash of the data, so if the contract has this id, it has exactly this list.
  if (await client.summary(tree.id)) return void count.matches++;
  if (!signer) {
    count.missing++;
    return console.log(`${coin.code}: not published`);
  }
  await (sending = sending.then(() => client.send(client.open(coin, coin.range, tree.root), signer)));
  count.published++;
}

const queue = [...(coins as Snapshot[])];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) await check(c);
  }),
);
console.log(`${coins.length} buyer lists rebuilt: ${count.matches} already on the contract, ${count.published} published now, ${count.missing} missing, ${count.wrong} wrong`);
process.exit(count.missing || count.wrong ? 1 : 0);
