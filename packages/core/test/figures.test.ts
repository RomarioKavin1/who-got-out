import { Address, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { addressBytes, formatShare, formatXlm, parseAsset, toStroops } from "../src/asset.ts";
import { buildBuyerTree, toHex } from "../src/buyer-tree.ts";
import { gotOut, type Trade, tally } from "../src/figures.ts";
import { listedCoins } from "../src/toml.ts";

const trade = (seller: string | undefined, buyer: string | undefined, coin: number, xlm: number): Trade => ({
  ledger: 1,
  time: "",
  seller,
  buyer,
  coin: BigInt(coin),
  xlm: BigInt(xlm),
});

describe("tally", () => {
  it("adds up what buyers paid and got back", () => {
    const f = tally([trade("S", "A", 100, 100), trade("S", "B", 50, 50), trade("A", "B", 100, 30)]);
    expect(f.buyers).toEqual([
      { account: "A", paid: 100n, back: 30n },
      { account: "B", paid: 80n, back: 0n },
    ]);
    expect([f.paid, f.back, f.underTen, f.trades]).toEqual([180n, 30n, 1, 3]);
    expect(f.topSeller).toEqual({ account: "S", received: 150n });
  });

  it("counts a buyer as out once 99% came back", () => {
    expect([98n, 99n, 100n, 300n].map((back) => gotOut({ paid: 100n, back }))).toEqual([false, true, true, true]);
  });

  it("doesn't treat a seller who buys a little as a buyer who got rich", () => {
    // S bought 10 coins and sold 1,000 for 1,000: only the 10 it bought count, so 10 back.
    const f = tally([trade("S", "A", 1000, 1000), trade("A", "S", 10, 5)]);
    expect(f.buyers.find((b) => b.account === "S")).toEqual({ account: "S", paid: 5n, back: 10n });
  });

  it("counts trades with a pool on one side", () => {
    const f = tally([trade(undefined, "A", 10, 10), trade("A", undefined, 10, 9)]);
    expect(f.buyers).toEqual([{ account: "A", paid: 10n, back: 9n }]);
    expect(f.received).toBe(19n);
  });

  it("gives the same result in any order", () => {
    const t = [trade("S", "A", 10, 10), trade("A", "B", 5, 7), trade("B", "C", 1, 3), trade("S", "C", 4, 4)];
    expect(tally(t)).toEqual(tally([...t].reverse()));
  });

  it("puts exactly 10% back outside the under-10% group", () => {
    expect(tally([trade("S", "A", 100, 100), trade("A", "X", 100, 10)]).underTen).toBe(1); // X only
  });
});

describe("amounts", () => {
  it("keeps every stroop", () => {
    expect(toStroops("922337203685.4775807")).toBe(9223372036854775807n);
    expect(toStroops("0.0000001")).toBe(1n);
    expect(toStroops("5")).toBe(50_000_000n);
  });
  it("never rounds a share to a misleading 0% or 100%", () => {
    expect(formatShare(0n, 100n)).toBe("0%");
    expect(formatShare(1n, 100_000n)).toBe("under 0.1%");
    expect(formatShare(44n, 10_000n)).toBe("0.4%");
    expect(formatShare(12n, 100n)).toBe("12%");
    expect(formatShare(9_999n, 10_000n)).toBe("over 99%");
    expect(formatShare(3n, 2n)).toBe("150%");
  });
  it("shows small XLM amounts with decimals", () => {
    expect(formatXlm(484_258_0000000n)).toBe("484,258");
    expect(formatXlm(4_500_000n)).toBe("0.45");
  });
});

describe("encoding", () => {
  const issuer = "GAK4MRTIR4WNVOG7NFLF3XQ2VV2JBT2GU22C5IBU662IDHQPKB2C6OTI";
  it("reads addresses the way the Stellar SDK does", () => {
    const sdk = new Address(issuer).toScVal().toXDR();
    expect(toHex(sdk.subarray(sdk.length - 32))).toBe(toHex(addressBytes(issuer)!));
    expect(xdr.ScVal.scvBytes(Buffer.from("DEMO")).toXDR("hex")).toBe("0000000d0000000444454d4f");
    expect(parseAsset(`DEMO:${issuer}`)).toEqual({ code: "DEMO", issuer });
    expect(parseAsset(`DEMO:${issuer.replace("6OTI", "6OTA")}`)).toBeNull();
  });

  it("gives every buyer a path that leads to the root", async () => {
    const { sha256 } = await import("@noble/hashes/sha2.js");
    const { StrKey } = await import("@stellar/stellar-sdk");
    for (const n of [1, 2, 3, 7, 8, 9]) {
      const buyers = Array.from({ length: n }, (_, i) => ({
        account: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, i + 1)),
        paid: BigInt(i + 1),
        back: 0n,
      }));
      const tree = buildBuyerTree({ code: "DEMO", issuer }, { from: 1, to: 2 }, buyers);
      const one = (b: (typeof buyers)[number]) => buildBuyerTree({ code: "DEMO", issuer }, { from: 1, to: 2 }, [b]).root;
      for (const b of buyers) {
        const root = tree.path(b.account)!.reduce((node, s) => {
          const [l, r] = toHex(node) < toHex(s) ? [node, s] : [s, node];
          return sha256(Uint8Array.from([1, ...l, ...r]));
        }, one(b));
        expect(toHex(root)).toBe(toHex(tree.root));
      }
      expect(tree.path(issuer)).toBeNull();
    }
  });
});

it("reads the coins a website lists as its own", () => {
  const usdc = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const other = "GAK4MRTIR4WNVOG7NFLF3XQ2VV2JBT2GU22C5IBU662IDHQPKB2C6OTI";
  const toml = `
[DOCUMENTATION]
ORG_NAME="Circle"
[[CURRENCIES]]
code = "USDC"
issuer="${usdc}" # mainnet
[[CURRENCIES]]
issuer='${other}'
code='EURC'
[[CURRENCIES]]
code="NOISSUER"
[[VALIDATORS]]
code="FAKE"
issuer="${usdc}"`;
  expect(listedCoins(toml)).toEqual([
    { code: "USDC", issuer: usdc },
    { code: "EURC", issuer: other },
  ]);
});

it("isn't slowed down by a hostile stellar.toml", () => {
  const start = performance.now();
  expect(listedCoins("[[CURRENCIES]]" + "\n".repeat(100_000) + "x")).toEqual([]);
  expect(performance.now() - start).toBeLessThan(500);
});
