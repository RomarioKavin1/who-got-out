// How facts are put into words. One place, so the badge, the panel and the website always agree.
// Facts only: never "safe", never "scam".
import { type Asset, assetKey, formatShare, formatXlm, shortAddress } from "./asset.ts";
import { type Exit, type Reading, WATCH_XLM } from "./live.ts";
import type { CoinReport } from "./report.ts";

const count = (n: number) => n.toLocaleString("en");
/** In UTC, like the ledger, so everyone reads the same date. */
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** On the reader's own calendar. */
const today = (now: Date) => now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The badge: a few words beside a coin. */
export function badgeText(r: CoinReport): string {
  if (r.money.state === "counted") {
    const { buyers, out } = r.money.totals;
    return `${count(out)} of ${count(buyers)} ${buyers === 1 ? "buyer" : "buyers"} got their money back so far`;
  }
  if (r.namesake) return `Not the ${r.namesake.code} most people hold`;
  if (r.domainConfirmed && r.profile.homeDomain) return `Listed by ${r.profile.homeDomain}`;
  // Not the number of holders: beside a coin, that would read as a recommendation.
  if (r.money.state === "no-trades") return "no sales for XLM in the past year";
  return r.money.limit ? `more than ${count(r.money.limit)} trades` : "too many trades to count";
}

export function moneyHeadline(r: CoinReport): string {
  if (r.money.state === "no-trades") return `Nobody has bought ${r.asset.code} with XLM in the past year.`;
  if (r.money.state === "too-many") return `${r.asset.code} has too many trades to add up here.`;
  const { buyers, out } = r.money.totals;
  return `${count(buyers)} ${buyers === 1 ? "account" : "accounts"} bought. ${count(out)} got their money back so far.`;
}

export function moneyDetails(r: CoinReport): string[] {
  if (r.money.state === "no-trades") return ["This only looks at trades for XLM on Stellar's own exchange. Its public data goes back about a year."];
  if (r.money.state === "too-many") {
    return [`${r.money.limit ? `More than ${count(r.money.limit)}. ` : ""}That's normal for widely used coins, and says nothing good or bad by itself.`];
  }
  const { totals: t, since, until } = r.money;
  const lines = [
    `Buyers paid ${formatXlm(t.paid)} XLM between ${date(since)} and ${date(until)}, and got ${formatXlm(t.back)} XLM back by selling (${formatShare(t.back, t.paid)}). Anyone who hasn't sold counts as nothing back.`,
  ];
  if (t.topSeller && t.received > 0n) {
    lines.push(`One account, ${shortAddress(t.topSeller.account)}, took in ${formatShare(t.topSeller.received, t.received)} of all the XLM paid.`);
  }
  if (r.money.live) lines.push("Stellar's public data goes back about a year. Earlier trades, if there were any, aren't included.");
  return lines;
}

const POWER = {
  "can freeze and take back": "The issuer can freeze this coin in your account, and take it back.",
  "can freeze": "The issuer can freeze this coin in your account.",
  "could turn on freezing": "The issuer can't freeze this coin in your account today, but can switch that on at any time.",
  "issuer account gone": "The issuer's account no longer exists. Unless it's made again, nobody can freeze this coin.",
  "none, locked": "The issuer can never freeze this coin or take it back.",
} as const;

export interface Fact {
  text: string;
  /** Something a buyer would want to notice before paying. */
  notice?: boolean;
}

export function facts(r: CoinReport): Fact[] {
  const { profile: p, namesake: n } = r;
  const out: Fact[] = [];
  if (n) {
    out.push({
      notice: true,
      text: `This isn't the ${n.code} most people hold. ${count(n.holders)} accounts are set up to hold that one${n.domain ? `, and it's listed by ${n.domain}` : ""}. Its issuer is ${shortAddress(n.issuer)}; this one's is ${shortAddress(r.asset.issuer)}.`,
    });
  }
  if (!p.homeDomain) out.push({ text: "The issuer names no website." });
  else if (r.domainConfirmed) out.push({ text: `${p.homeDomain} lists this coin as its own. That tells you who runs it, not whether to trust them.` });
  else if (r.domainConfirmed === false) out.push({ notice: true, text: `The issuer claims to be ${p.homeDomain}, but that website doesn't list this coin.` });
  else out.push({ text: `The issuer claims to be ${p.homeDomain}. We couldn't check that with the website.` });
  out.push({ text: POWER[p.issuerPower], notice: p.issuerPower === "can freeze and take back" || undefined });
  out.push({ text: `${count(p.holders)} ${p.holders === 1 ? "account is" : "accounts are"} set up to hold it. Some may be empty.` });
  return out;
}

export function roundTripText(code: string, spent: string, left: string | null): string {
  if (left === null) return `There isn't enough ${code} for sale on Stellar's exchange to spend ${spent} XLM on it right now.`;
  if (Number(left) === 0) return `Spend ${spent} XLM on ${code} now, and you couldn't sell it all straight back.`;
  const shown = roughly(left);
  return `Sell the ${code} straight back, and of your ${spent} XLM you'd have ${shown === "0" ? "under 0.1 XLM" : `about ${shown}`} left.`;
}

const roughly = (amount: string) => Number(amount).toLocaleString("en", { maximumFractionDigits: Number(amount) < 100 ? 1 : 0 });
const someCoins = (amount: string) => (Number(amount) < 0.001 ? "under 0.001" : count(Number(amount)));
export const someXlm = (amount: string) => (roughly(amount) === "0" ? "under 0.1 XLM" : `about ${roughly(amount)} XLM`);

/** What an account still has, and what it could get out. `yours` when it's the reader's own. */
export function exitText(code: string, exit: Exit, yours = false): string {
  const [who, they] = yours ? ["You", "you"] : ["That account", "it"];
  const have = yours ? "have" : "has";
  switch (exit.state) {
    case "no-account":
      return yours ? "There's no account with that address." : "That account no longer exists.";
    case "empty":
      return `${who} ${have} no ${code} in ${yours ? "that account" : "it"} now.`;
    case "blocked":
      return `${who} still ${have} ${someCoins(exit.coins)} ${code}, but the issuer doesn't let ${they} sell.`;
    case "holds": {
      const still = `${who} still ${have} ${someCoins(exit.coins)} ${code}.`;
      return exit.xlm === null ? `${still} Right now they can't all be sold at once.` : `${still} Selling all of it right now would bring ${someXlm(exit.xlm)}.`;
    }
  }
}

/** A reply to paste where the coin was recommended. Dated, because it goes stale. */
export function replyText(asset: Asset, spent: string, left: string | null, now: Date, report?: CoinReport, link?: string): string {
  const { code } = asset;
  const lines: string[] = [];
  if (report?.money.state === "counted") {
    const { totals: t, until } = report.money;
    lines.push(`Before I buy ${code}: ${count(t.buyers)} ${t.buyers === 1 ? "account" : "accounts"} had bought it by ${date(until)}, and ${t.out ? count(t.out) : "none"} had got their money back by selling.`);
  } else if (report?.money.state === "no-trades") lines.push(moneyHeadline(report));
  lines.push(
    left === null || Number(left) === 0
      ? `${roundTripText(code, spent, left)} (${today(now)})`
      : `If I spent ${spent} XLM on ${code} today (${today(now)}) and sold it straight back, I'd have ${someXlm(left)} left.`,
  );
  lines.push("Would you buy it back from me if it goes wrong?");
  // The name alone could mean another coin.
  lines.push(link ? `Check it: ${link}` : `The exact coin: ${assetKey(asset)}`);
  return lines.join("\n");
}

export const watchText = (code: string, { left }: Reading) =>
  left === null ? `not enough ${code} for sale` : Number(left) === 0 ? "couldn't sell it all" : `${someXlm(left)} left`;

const FREEZES: readonly Reading["issuerPower"][] = ["can freeze", "can freeze and take back"];

/** What got worse for someone holding a coin. Empty if nothing did. */
export function whatChanged(code: string, then: Reading, now: Reading): string[] {
  const out: string[] = [];
  const [before, after] = [Number(then.left), Number(now.left)];
  if (before > 0 && after <= before / 2) {
    const today = now.left === null ? `there isn't enough ${code} for sale` : after === 0 ? "you couldn't sell it all" : `you'd have ${someXlm(now.left)}`;
    out.push(`Buy with ${WATCH_XLM} XLM and sell straight back: you'd have had ${watchText(code, then)}. Now ${today}.`);
  }
  if (now.issuerPower !== then.issuerPower && FREEZES.indexOf(now.issuerPower) > FREEZES.indexOf(then.issuerPower)) {
    out.push(now.issuerPower === "can freeze" ? "The issuer switched on freezing. It can now freeze this coin in your account." : "The issuer can now take this coin back out of your account.");
  }
  return out;
}
