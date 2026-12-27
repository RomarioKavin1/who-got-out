// What a live lookup asks for, and what it concludes. Badges appear without anyone asking, so they
// must never contact a server the coin's issuer picked.
import { afterEach, expect, it, vi } from "vitest";
import { toStroops } from "../src/asset.ts";
import { confirmDomain, fetchTrades } from "../src/horizon.ts";
import { type CoinData, liveReport, quickReport } from "../src/report.ts";

afterEach(() => vi.unstubAllGlobals());

const coin = { code: "TEST", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" };
const none: CoinData = { snapshots: [], known: [] };

/** A public server with one coin, whose issuer claims shop.example, and this many trades in each page. */
function network(o: { perPage?: number; toml?: string } = {}) {
  const hosts = new Set<string>();
  let ledger = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    const { hostname, pathname } = new URL(url);
    hosts.add(hostname);
    if (pathname.endsWith("stellar.toml")) return new Response(o.toml ?? `[[CURRENCIES]]\ncode="TEST"\nissuer="${coin.issuer}"\n`);
    if (pathname.startsWith("/accounts/")) return Response.json({ home_domain: "shop.example" });
    const records = pathname === "/assets"
      ? [{ accounts: { authorized: 3 }, flags: {} }]
      : Array.from({ length: o.perPage ?? 1 }, () => {
          const id = `${BigInt(++ledger) << 32n}-0`;
          return { id, paging_token: id, ledger_close_time: "2026-12-01T00:00:00Z", base_account: "GSELLER", counter_account: `GBUYER${ledger}`, base_amount: "1", counter_amount: "1.5" };
        });
    return Response.json({ _embedded: { records } });
  });
  return hosts;
}

it("asks the issuer's own website only when someone opens the details", async () => {
  let hosts = network();
  expect((await quickReport(coin, none))?.domainConfirmed).toBeNull();
  expect([...hosts]).toEqual(["horizon.stellar.org"]);
  hosts = network();
  expect((await liveReport(coin, none))?.domainConfirmed).toBe(true);
  expect(hosts).toContain("shop.example");
});

it("never gives figures from part of a coin's trades", async () => {
  network({ perPage: 200 });
  expect((await quickReport(coin, none))?.money.state).toBe("too-many");
  network({ perPage: 2 });
  expect((await quickReport(coin, none))?.money).toMatchObject({ state: "counted", totals: { buyers: 2, paid: 30_000_000n, back: 0n } });
});

it("calls a coin a namesake only if it's a different coin", async () => {
  const known = { ...coin, holders: 9, domain: "shop.example" } as CoinData["known"][number];
  network();
  expect((await quickReport(coin, { ...none, known: [known] }))?.namesake).toBeUndefined();
  expect((await quickReport({ ...coin, issuer: "GOTHER" }, { ...none, known: [known] }))?.namesake).toEqual(known);
});

it("doesn't contact addresses that aren't real domains, and stops reading a file that never ends", async () => {
  const hosts = network();
  for (const d of ["192.168.0.1", "localhost", "nas.local", "shop.example/x"]) expect(await confirmDomain(coin, d)).toBeNull();
  expect(hosts.size).toBe(0);
  let sent = 0;
  const endless = new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(10_000).fill(++sent && 35)) });
  vi.stubGlobal("fetch", async () => new Response(endless));
  expect(await confirmDomain(coin, "shop.example")).toBe(false);
  expect(sent).toBeLessThan(20);
});

it("stops at the end of the range, which isn't included", async () => {
  network({ perPage: 5 });
  expect((await fetchTrades(coin, { range: { from: 1, to: 4 } })).trades.map((t) => t.ledger)).toEqual([1, 2, 3]);
});

it("reads amounts exactly", () => {
  expect([toStroops("1.5"), toStroops("2"), toStroops("0.0000001")]).toEqual([15_000_000n, 20_000_000n, 1n]);
});
