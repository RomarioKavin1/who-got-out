import { describe, expect, it } from "vitest";
import { mentionsStellar, scanText, scanUrl } from "../src/scan.ts";

const USDC = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const BRIDGE = "GAK4MRTIR4WNVOG7NFLF3XQ2VV2JBT2GU22C5IBU662IDHQPKB2C6OTI";
const found = (text: string, names?: Map<string, { code: string; issuer: string }[]>) =>
  scanText(text, names).map((m) => text.slice(m.start, m.end));

describe("scanText", () => {
  it("finds coins and accounts, with their exact position", () => {
    const text = `Buy GoogleBridge:${BRIDGE}, or USDC-${USDC}. Issuer: ${USDC}`;
    expect(found(text)).toEqual([`GoogleBridge:${BRIDGE}`, `USDC-${USDC}`, USDC]);
    expect(scanText(text)[0]).toMatchObject({ kind: "asset", asset: { code: "GoogleBridge", issuer: BRIDGE } });
    expect(scanText(text)[2]).toMatchObject({ kind: "account", account: USDC });
  });

  it("ignores lookalikes", () => {
    const typo = USDC.replace("ZSEJ", "ZSEK");
    for (const text of [typo, `X${USDC}`, `${USDC}A`, USDC.toLowerCase(), USDC.slice(0, 55), "0x" + "a".repeat(64), "G".repeat(56)]) {
      expect(found(text), text).toEqual([]);
    }
  });

  const names = new Map(["HOPE", "GoogleBridge"].map((code) => [code, [{ code, issuer: BRIDGE }]]));

  it("finds known names as whole words only", () => {
    expect(found("Get GoogleBridge now, $GoogleBridge! (GoogleBridge)", names)).toEqual(["GoogleBridge", "$GoogleBridge", "GoogleBridge"]);
    expect(found("googlebridge GoogleBridges GoogleBridge_X GoogleBridge.com x.GoogleBridge @GoogleBridge GoogleBridge-1", names)).toEqual([]);
    expect(found("Get GoogleBridge now")).toEqual([]);
  });

  it("needs a $ before short names, which are often ordinary words", () => {
    expect(found("I HOPE you buy $HOPE", names)).toEqual(["$HOPE"]);
  });

  it("doesn't take a label before an address for a coin", () => {
    expect(scanText(`Address:${BRIDGE} to:${BRIDGE}`).map((m) => m.kind)).toEqual(["account", "account"]);
  });

  it("doesn't report a name inside a full coin id", () => {
    expect(scanText(`GoogleBridge:${BRIDGE} and GoogleBridge`, names).map((m) => m.kind)).toEqual(["asset", "name"]);
  });
});

describe("scanUrl", () => {
  it("reads explorer and exchange links", () => {
    for (const href of [
      `https://stellar.expert/explorer/public/asset/USDC-${USDC}`,
      `https://stellar.expert/explorer/public/asset/USDC-${USDC}-1`,
      `https://lobstr.co/trade/native/USDC:${USDC}`,
      `https://aqua.network/swap/native/USDC%3A${USDC}/`,
      `https://example.com/?asset=USDC:${USDC}`,
      `https://example.com/app#/coin/USDC-${USDC}`,
    ]) {
      expect(scanUrl(href), href).toEqual({ kind: "asset", asset: { code: "USDC", issuer: USDC } });
    }
    expect(scanUrl(`https://stellar.expert/explorer/public/account/${USDC}`)).toEqual({ kind: "account", account: USDC });
  });

  it("ignores test networks, other schemes and broken links", () => {
    for (const href of [
      `https://stellar.expert/explorer/testnet/asset/USDC-${USDC}`,
      `https://horizon-testnet.stellar.org/accounts/${USDC}`,
      `javascript:alert("${USDC}")`,
      `https://example.com/%E0%A4%A/${USDC}`,
      "https://example.com/",
      "not a link",
    ]) {
      expect(scanUrl(href), href).toBeNull();
    }
  });
});

it("tells Stellar pages from pages that use the word 'stellar'", () => {
  expect(mentionsStellar("Trade on the Stellar network")).toBe(true);
  expect(mentionsStellar("Pay 40 XLM")).toBe(true);
  expect(mentionsStellar("A stellar performance, five stars")).toBe(false);
});

describe("text someone pasted to look for coins", () => {
  const known = new Map(["GREENLIGHT", "HOPE"].map((code) => [code, [{ code, issuer: BRIDGE }]]));
  const codes = (text: string, asked = true) => scanText(text, known, asked).map((m) => (m.kind === "name" ? m.code : m.kind));

  it("finds a long name in any case, and a short one written like the coin", () => {
    expect(codes("buy greenlight now")).toEqual(["GREENLIGHT"]);
    expect(codes("buy HOPE now")).toEqual(["HOPE"]);
  });
  it("still reads short words as words", () => expect(codes("I hope so")).toEqual([]));
  it("stays strict on pages nobody asked about", () => {
    expect(codes("buy greenlight now, or HOPE", false)).toEqual([]);
  });
});
