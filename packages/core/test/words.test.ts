import { describe, expect, it } from "vitest";
import coins from "../../../data/coins.json" with { type: "json" };
import known from "../../../data/known.json" with { type: "json" };
import { assetKey, formatXlm, isAccount } from "../src/asset.ts";
import type { Reading } from "../src/live.ts";
import type { KnownCoin } from "../src/known.ts";
import { type CoinReport, snapshotReport } from "../src/report.ts";
import type { Snapshot } from "../src/snapshot.ts";
import { badgeText, facts, exitText, moneyDetails, moneyHeadline, replyText, roundTripText, whatChanged } from "../src/words.ts";

const data = { snapshots: coins as Snapshot[], known: known as KnownCoin[] };
const usdc = data.known.find((k) => k.code === "USDC")!;
const other = data.snapshots[0]!.issuer;

const report = (over: Partial<CoinReport> = {}): CoinReport => ({
  asset: { code: "TEST", issuer: other },
  profile: { holders: 1, homeDomain: "test.example", issuerPower: "none, locked" },
  domainConfirmed: true,
  money: { state: "no-trades" },
  ...over,
});
const texts = (r: CoinReport) => facts(r).map((f) => f.text).join("\n");

describe("the badge", () => {
  it("leads with money, then a borrowed name, then who lists it", () => {
    expect(badgeText(snapshotReport(data.snapshots[0]!, data))).toMatch(/^[\d,]+ of [\d,]+ buyers got their money back so far$/);
    expect(badgeText(report({ namesake: usdc }))).toBe("Not the USDC most people hold");
    expect(badgeText(report())).toBe("Listed by test.example");
    expect(badgeText(report({ domainConfirmed: false }))).toBe("no sales for XLM in the past year");
  });
});

describe("facts", () => {
  it("says when a website doesn't list the coin, and when we couldn't tell", () => {
    expect(texts(report({ domainConfirmed: false }))).toContain("that website doesn't list this coin");
    expect(texts(report({ domainConfirmed: null }))).toContain("We couldn't check");
    expect(texts(report({ profile: { holders: 2, issuerPower: "can freeze" } }))).toContain("names no website");
  });

  it("gives both issuers when a name is borrowed", () => {
    const text = texts(report({ asset: { code: "usdc", issuer: other }, namesake: usdc }));
    expect(text).toContain(usdc.issuer.slice(0, 4));
    expect(text).toContain(other.slice(0, 4));
  });

  it("never gives a verdict", () => {
    for (const s of data.snapshots) {
      const r = snapshotReport(s, data);
      expect([badgeText(r), moneyHeadline(r), ...moneyDetails(r), texts(r)].join(" ")).not.toMatch(/\b(safe|scam|fraud|legit|trusted|verified coin)\b/i);
    }
  });
});

it("describes selling straight back", () => {
  expect(roundTripText("X", "500", null)).toContain("isn't enough X for sale");
  expect(roundTripText("X", "500", "0")).toContain("couldn't sell it all");
  expect(roundTripText("X", "500", "0.01")).toBe("500 XLM in, under 0.1 out.");
  expect(roundTripText("X", "500", "1.14")).toBe("500 XLM in, about 1.1 out.");
  expect(roundTripText("X", "500", "412.7")).toBe("500 XLM in, about 413 out.");
});

it("describes what an account could get out", () => {
  expect(exitText("X", { state: "no-account" })).toBe("That account no longer exists.");
  expect(exitText("X", { state: "empty" })).toBe("That account has no X in it now.");
  expect(exitText("X", { state: "empty" }, true)).toBe("You have no X in that account now.");
  expect(exitText("X", { state: "blocked", coins: "5.0000000" })).toContain("5 X, but the issuer doesn't let it sell");
  expect(exitText("X", { state: "holds", coins: "1234.5", xlm: "73.21" })).toBe("That account still has 1,234.5 X. Selling all of it right now would bring about 73.2 XLM.");
  expect(exitText("X", { state: "holds", coins: "5", xlm: null }, true)).toBe("You still have 5 X. Right now they can't all be sold at once.");
  expect(exitText("X", { state: "blocked", coins: "0.0000001" })).toContain("still has under 0.001 X");
});

it("writes a dated reply that says exactly which coin", () => {
  const s = data.snapshots[0]!;
  const now = new Date("2026-12-27T12:00:00Z");
  const reply = replyText(s, "100", "72.41", now, snapshotReport(s, data));
  expect(reply).toMatch(/^Before I buy .*: [\d,]+ accounts had bought it by .*, and [\d,]+ had got their money back by selling\.\nIf I spent 100 XLM on .* today \(27 Dec 2026\) and sold it straight back, I'd have about 72.4 XLM left\.\nWould you buy it back/);
  expect(reply).toContain(assetKey(s));
  expect(replyText(s, "100", null, now, undefined, "https://x.example/coin")).toMatch(/isn't enough .*\nWould you .*\nCheck it: https:\/\/x.example\/coin$/);
});

it("reports only what got worse for a holder", () => {
  const at = (left: string | null, issuerPower: Reading["issuerPower"] = "could turn on freezing"): Reading => ({ at: 0, left, issuerPower });
  expect(whatChanged("X", at("72"), at("36.1"))).toEqual([]);
  expect(whatChanged("X", at("72"), at("99"))).toEqual([]);
  expect(whatChanged("X", at(null), at("0"))).toEqual([]);
  expect(whatChanged("X", at("72"), at("36"))).toEqual(["Buy with 100 XLM and sell straight back: you'd have had about 72 XLM left. Now you'd have about 36 XLM."]);
  expect(whatChanged("X", at("72"), at("0"))[0]).toContain("Now you couldn't sell it all.");
  expect(whatChanged("X", at("72"), at(null))[0]).toContain("Now there isn't enough X for sale.");
  expect(whatChanged("X", at("72"), at("72", "can freeze"))[0]).toContain("switched on freezing");
  expect(whatChanged("X", at("72", "can freeze"), at("72", "can freeze and take back"))[0]).toContain("take this coin back");
  expect(whatChanged("X", at("72", "can freeze"), at("72", "none, locked"))).toEqual([]);
});

describe("the shipped figures", () => {
  it("add up", () => {
    expect(new Set(data.snapshots.map(assetKey)).size).toBe(data.snapshots.length);
    for (const s of data.snapshots) {
      expect(isAccount(s.issuer), s.code).toBe(true);
      expect(s.entry, s.code).toMatch(/^[0-9a-f]{64}$/);
      expect(s.underTen, s.code).toBeLessThanOrEqual(s.buyers);
      expect(BigInt(s.back), s.code).toBeLessThanOrEqual(BigInt(s.received));
      expect(s.range.from, s.code).toBeLessThan(s.range.to);
    }
  });
});

it("amounts never round up past a limit, or down to nothing", () => {
  expect(formatXlm(39_6000000n)).toBe("39.6");
  expect(formatXlm(39_9999999n)).toBe("39.99");
  expect(formatXlm(40_0000000n)).toBe("40");
  expect(formatXlm(1n)).toBe("under 0.01");
  expect(formatXlm(0n)).toBe("0");
});
