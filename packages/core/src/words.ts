// How facts are put into words. One place, so the badge, the panel and the website always agree.
// Facts only: never "safe", never "scam".
import { formatShare, formatXlm, shortAddress } from "./asset.ts";
import type { CoinReport } from "./report.ts";

const count = (n: number) => n.toLocaleString("en");
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The badge: a few words beside a coin. */
export function badgeText(r: CoinReport): string {
  if (r.money.state === "counted") {
    const { buyers, paid, back } = r.money.totals;
    return `${count(buyers)} ${buyers === 1 ? "buyer" : "buyers"} got ${formatShare(back, paid)} of their money back so far`;
  }
  if (r.namesake) return `Not the ${r.namesake.code} most people hold`;
  if (r.domainConfirmed && r.profile.homeDomain) return `Listed by ${r.profile.homeDomain}`;
  // Not the number of holders: beside a coin, that would read as a recommendation.
  return r.money.state === "no-trades" ? "no sales for XLM in the past year" : "too many trades to count";
}

export function moneyHeadline(r: CoinReport): string {
  if (r.money.state === "no-trades") return `Nobody has bought ${r.asset.code} with XLM in the past year.`;
  if (r.money.state === "too-many") return `${r.asset.code} has too many trades to add up here.`;
  const { buyers, paid, back } = r.money.totals;
  return `${count(buyers)} ${buyers === 1 ? "account" : "accounts"} bought. So far, selling got them ${formatShare(back, paid)} of their money back.`;
}

export function moneyDetails(r: CoinReport): string[] {
  if (r.money.state === "no-trades") return ["This only looks at trades for XLM on Stellar's own exchange. Its public data goes back about a year."];
  if (r.money.state === "too-many") {
    return [`More than ${count(r.money.limit)}. That's normal for widely used coins, and says nothing good or bad by itself.`];
  }
  const { totals: t, since, until } = r.money;
  const lines = [
    `Buyers paid ${formatXlm(t.paid)} XLM between ${date(since)} and ${date(until)}, and got ${formatXlm(t.back)} XLM back by selling.`,
    `${count(t.underTen)} of ${count(t.buyers)} got back less than 10% of what they paid. That includes buyers who haven't tried to sell.`,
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
  const n = Number(left);
  if (n === 0) return `Spend ${spent} XLM on ${code} now, and you couldn't sell it all straight back.`;
  const shown = n.toLocaleString("en", { maximumFractionDigits: n < 100 ? 1 : 0 });
  return `Sell the ${code} straight back, and of your ${spent} XLM you'd have ${shown === "0" ? "under 0.1 XLM" : `about ${shown}`} left.`;
}
