import { afterEach, expect, it, vi } from "vitest";
import { fetchTrades } from "../src/horizon.ts";

afterEach(() => vi.unstubAllGlobals());

/** Answers like Horizon would for a coin with this many trades. */
function coinWith(total: number) {
  let sent = 0;
  vi.stubGlobal("fetch", async () => {
    const records = Array.from({ length: Math.min(200, total - sent) }, () => {
      const id = `${(BigInt(++sent) << 32n).toString()}-0`;
      return { id, paging_token: id, ledger_close_time: "2026-12-01T00:00:00Z", base_amount: "1", counter_amount: "1" };
    });
    return Response.json({ _embedded: { records } });
  });
  return fetchTrades({ code: "TEST", issuer: "G" }, { maxPages: 2 });
}

it("counts a coin with exactly as many trades as the limit, and stops above it", async () => {
  for (const [total, complete] of [[0, true], [399, true], [400, true], [401, false]] as const) {
    const history = await coinWith(total);
    expect([total, history.trades.length, history.complete]).toEqual([total, Math.min(total, 400), complete]);
  }
});
