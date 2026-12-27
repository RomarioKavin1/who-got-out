import { describe, expect, it } from "vitest";
import coins from "../../../data/coins.json" with { type: "json" };
import known from "../../../data/known.json" with { type: "json" };
import { assetKey, isAccount } from "../src/asset.ts";
import type { KnownCoin } from "../src/known.ts";
import { type CoinReport, snapshotReport } from "../src/report.ts";
import type { Snapshot } from "../src/snapshot.ts";
import { badgeText, facts, moneyDetails, moneyHeadline, roundTripText } from "../src/words.ts";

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
    expect(badgeText(snapshotReport(data.snapshots[0]!, data))).toMatch(/^[\d,]+ buyers got (under )?[\d.]+% of their money back so far$/);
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
  expect(roundTripText("X", "500", "0.01")).toContain("under 0.1 XLM");
  expect(roundTripText("X", "500", "1.14")).toContain("about 1.1 left");
  expect(roundTripText("X", "500", "412.7")).toContain("about 413 left");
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
