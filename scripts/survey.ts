// npm run survey: measures every coin in data/watched.json from public mainnet trades and writes
// data/coins.json. Run `npm run entries -- --publish` afterwards to put the new buyer lists on testnet.
import { readFileSync, writeFileSync } from "node:fs";
import {
  assetKey,
  buildBuyerTree,
  confirmDomain,
  fetchProfile,
  fetchTrades,
  formatShare,
  formatXlm,
  getJson,
  HORIZON,
  parseAsset,
  type Snapshot,
  tally,
  toHex,
} from "../packages/core/src/index.ts";

const data = new URL("../data/", import.meta.url);
const watched = (JSON.parse(readFileSync(new URL("watched.json", data), "utf8")) as string[]).map((w) => parseAsset(w)!);

// One end for every coin, so all figures are as of the same moment.
const latest = (await getJson<{ _embedded: { records: { sequence: number; closed_at: string }[] } }>(
  `${HORIZON}/ledgers?order=desc&limit=1`,
))!._embedded.records[0]!;

const out: Snapshot[] = [];
const everyone = new Map<string, { paid: bigint; back: bigint; coins: number }>();

async function measure(asset: (typeof watched)[number]) {
  const [{ trades }, profile] = await Promise.all([
    fetchTrades(asset, { range: { from: 0, to: latest.sequence } }),
    fetchProfile(asset),
  ]);
  if (!trades.length || !profile) return console.log(`${asset.code}: no longer there, skipped`);
  const f = tally(trades);
  const range = { from: trades[0]!.ledger, to: latest.sequence };
  const tree = buildBuyerTree(asset, range, f.buyers);
  for (const b of f.buyers) {
    const e = everyone.get(b.account) ?? { paid: 0n, back: 0n, coins: 0 };
    everyone.set(b.account, { paid: e.paid + b.paid, back: e.back + b.back, coins: e.coins + 1 });
  }
  out.push({
    ...asset,
    range,
    since: trades[0]!.time,
    until: latest.closed_at,
    buyers: f.buyers.length,
    underTen: f.underTen,
    trades: f.trades,
    paid: `${f.paid}`,
    back: `${f.back}`,
    received: `${f.received}`,
    topSeller: f.topSeller && { account: f.topSeller.account, received: `${f.topSeller.received}` },
    profile,
    domainConfirmed: profile.homeDomain ? await confirmDomain(asset, profile.homeDomain) : null,
    entry: toHex(tree.id),
  });
  console.log(`${asset.code}: ${f.buyers.length} bought, ${formatXlm(f.paid)} XLM, ${formatShare(f.back, f.paid)} back`);
}

const queue = [...watched];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let a = queue.shift(); a; a = queue.shift()) await measure(a);
  }),
);
out.sort((a, b) => b.buyers - a.buyers || (assetKey(a) < assetKey(b) ? -1 : 1));
writeFileSync(new URL("coins.json", data), `${JSON.stringify(out, null, 1)}\n`);

const people = [...everyone.values()];
const sum = (pick: (p: (typeof people)[number]) => bigint) => people.reduce((n, p) => n + pick(p), 0n);
const repeat = people.filter((p) => p.coins >= 5).length;
console.log(
  `\n${out.length} coins, ${people.length} accounts, ${formatXlm(sum((p) => p.paid))} XLM paid, ` +
    `${formatShare(sum((p) => p.back), sum((p) => p.paid))} came back, ${repeat} accounts bought five or more`,
);
