// npm run survey: measures every coin in data/watched.json from public mainnet trades, keeps the ones
// that fit the rule below, and writes data/coins.json, data/totals.json and each coin's buyers in data/buyers. The candidates in
// watched.json came from a one-off look at recent trades, so they aren't every coin that fits. Run `npm run entries -- --publish` afterwards to put the new buyer lists on testnet.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import {
  assetKey,
  buildBuyerTree,
  buyerFile,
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
  type Trade,
  toHex,
  writeBuyers,
} from "../packages/core/src/index.ts";

/** The rule, as the website's How it works page states it. */
const FIRST_SOLD = "2026-11-24";
const MIN_XLM = 20_000n * 10_000_000n;
const EARLY_BUYERS = 20;

/** Why a coin doesn't fit the rule, or null if it does. */
function breaksRule(trades: Trade[]): string | null {
  if (trades[0]!.time < FIRST_SOLD) return `first sold ${trades[0]!.time.slice(0, 10)}`;
  if (tally(trades).received < MIN_XLM) return "took in under 20,000 XLM";
  const buyers = new Set<string>();
  const end = trades.findIndex((t) => t.buyer && buyers.add(t.buyer).size === EARLY_BUYERS);
  if (end < 0) return `fewer than ${EARLY_BUYERS} buyers`;
  const early = tally(trades.slice(0, end + 1));
  if (!early.topSeller || early.topSeller.received * 10n < early.received * 9n) return "no single early seller";
  const resold = early.buyers.filter((b) => b.back > 0n && b.account !== early.topSeller!.account).length;
  return resold > 1 ? `${resold} early buyers resold` : null;
}

const data = new URL("../data/", import.meta.url);
const watched = (JSON.parse(readFileSync(new URL("watched.json", data), "utf8")) as string[]).map((w) => parseAsset(w)!);

// One end for every coin, so all figures are as of the same moment.
const latest = (await getJson<{ _embedded: { records: { sequence: number; closed_at: string }[] } }>(
  `${HORIZON}/ledgers?order=desc&limit=1`,
))!._embedded.records[0]!;

const buyersDir = new URL("buyers/", data);
rmSync(buyersDir, { recursive: true, force: true });
mkdirSync(buyersDir);
const out: Snapshot[] = [];
const everyone = new Map<string, { paid: bigint; back: bigint; coins: number }>();

async function measure(asset: (typeof watched)[number]) {
  const [{ trades }, profile] = await Promise.all([
    fetchTrades(asset, { range: { from: 0, to: latest.sequence } }),
    fetchProfile(asset),
  ]);
  if (!trades.length || !profile) return console.log(`${asset.code}: no longer there, skipped`);
  const problem = breaksRule(trades);
  if (problem) return console.log(`${asset.code}: left out, ${problem}`);
  const f = tally(trades);
  const range = { from: trades[0]!.ledger, to: latest.sequence };
  const tree = buildBuyerTree(asset, range, f.buyers);
  for (const b of f.buyers) {
    const e = everyone.get(b.account) ?? { paid: 0n, back: 0n, coins: 0 };
    everyone.set(b.account, { paid: e.paid + b.paid, back: e.back + b.back, coins: e.coins + 1 });
  }
  writeFileSync(new URL(buyerFile(asset), buyersDir), writeBuyers(f.buyers));
  out.push({
    ...asset,
    range,
    since: trades[0]!.time,
    until: latest.closed_at,
    buyers: f.buyers.length,
    underTen: f.underTen,
    out: f.out,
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
// Someone who bought several coins is one account here, but counts once per coin in coins.json.
writeFileSync(new URL("totals.json", data), `${JSON.stringify({ accounts: people.length, boughtFiveOrMore: repeat }, null, 1)}\n`);
console.log(
  `\n${out.length} coins, ${people.length} accounts, ${formatXlm(sum((p) => p.paid))} XLM paid, ` +
    `${formatShare(sum((p) => p.back), sum((p) => p.paid))} came back, ${repeat} accounts bought five or more`,
);
