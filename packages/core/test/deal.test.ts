import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, expect, it, vi } from "vitest";
import { buildBuyerTree, toHex } from "../src/buyer-tree.ts";
import type { VoicesClient } from "../src/chain/client.ts";
import { isRealBuyerList } from "../src/chain/deal.ts";
import { type Trade, tally } from "../src/figures.ts";

afterEach(() => vi.unstubAllGlobals());

const [issuer, buyer, other] = [1, 2, 3].map((n) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey()) as [string, string, string];
const coin = { code: "TEST", issuer };
const at = (ledger: number) => new Date(ledger * 1000).toISOString();
const trade = (ledger: number, seller: string, to: string, xlm: string) => ({ ledger, seller, to, xlm });
// They paid 100 XLM, then sold for 300.
const history = [trade(10, issuer, buyer, "100"), trade(20, buyer, other, "300")];

/** Checks a list of what really happened in this range, against the coin's whole history. */
function check(range: { from: number; to: number }, asked: number) {
  const records = history.map((t) => {
    const id = `${BigInt(t.ledger) << 32n}-0`;
    return { id, paging_token: id, ledger_close_time: at(t.ledger), base_account: t.seller, counter_account: t.to, base_amount: "100", counter_amount: t.xlm };
  });
  vi.stubGlobal("fetch", async () => Response.json({ _embedded: { records } }));
  const inside: Trade[] = history
    .filter((t) => t.ledger >= range.from && t.ledger < range.to)
    .map((t) => ({ ledger: t.ledger, time: at(t.ledger), seller: t.seller, buyer: t.to, coin: 1_000_000_000n, xlm: BigInt(t.xlm) * 10_000_000n }));
  const entry = toHex(buildBuyerTree(coin, range, tally(inside).buyers).id);
  const voices = { network: { horizon: "https://horizon.example" }, summary: async (id: Uint8Array) => (toHex(id) === entry ? { asset: coin, range } : null) };
  return isRealBuyerList(voices as unknown as VoicesClient, coin, entry, new Date(at(asked)));
}

it("accepts a buyer list only if it covers every trade before the question", async () => {
  expect(await check({ from: 1, to: 30 }, 40)).toBe(true);
  // Leaves out the sale, so the buyer would look like they'd got nothing back.
  expect(await check({ from: 1, to: 15 }, 40)).toBe(false);
  expect(await check({ from: 15, to: 30 }, 40)).toBe(false);
  // The sale came after the question.
  expect(await check({ from: 1, to: 15 }, 18)).toBe(true);
});
