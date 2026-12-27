import { afterEach, expect, it, vi } from "vitest";
import { exitNow } from "../src/live.ts";

afterEach(() => vi.unstubAllGlobals());
const X = { code: "TEST", issuer: "GISSUER" };

/** Answers like Horizon would for an account with this balance, and an exchange paying these amounts. */
function look(balance: object | null, offers: string[] = []) {
  const asked: URL[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(new URL(url));
    if (url.includes("/paths/")) return Response.json({ _embedded: { records: offers.map((destination_amount) => ({ destination_amount })) } });
    const other = { balance: "9", asset_code: "TEST", asset_issuer: "SOMEONE ELSE", is_authorized: true };
    return balance ? Response.json({ balances: [other, balance, { balance: "3", asset_type: "native" }] }) : new Response(null, { status: 404 });
  });
  return exitNow(X, "GBUYER").then((exit) => ({ exit, asked }));
}
const holds = (balance: string, is_authorized = true) => ({ balance, asset_code: X.code, asset_issuer: X.issuer, is_authorized });

it("quotes exactly what the account has, at the best price", async () => {
  const { exit, asked } = await look(holds("12.5000000"), ["3.1", "10.2", "9.9"]);
  expect(exit).toEqual({ state: "holds", coins: "12.5000000", xlm: "10.2" });
  expect(asked[1]!.searchParams.get("source_amount")).toBe("12.5000000");
});

it("tells apart no account, no coins, frozen coins and no way to sell", async () => {
  expect((await look(null)).exit).toEqual({ state: "no-account" });
  expect((await look({ balance: "1", asset_code: "OTHER", asset_issuer: X.issuer })).exit).toEqual({ state: "empty" });
  expect((await look(holds("0.0000000"))).exit).toEqual({ state: "empty" });
  expect((await look(holds("5", false), ["1"])).exit).toEqual({ state: "blocked", coins: "5" });
  expect((await look(holds("5"))).exit).toEqual({ state: "holds", coins: "5", xlm: null });
});
