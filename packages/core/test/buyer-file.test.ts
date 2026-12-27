import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBuyerTree, type BuyerRow, buyerFile, readBuyers, type Snapshot, toHex } from "../src/index.ts";
import coins from "../../../data/coins.json" with { type: "json" };

const dir = new URL("../../../data/buyers/", import.meta.url);

it("every saved buyer list is exactly the one published on the contract", () => {
  expect(readdirSync(dir).sort()).toEqual(coins.map(buyerFile).sort());
  for (const coin of coins as Snapshot[]) {
    const buyers = readBuyers(JSON.parse(readFileSync(new URL(buyerFile(coin), dir), "utf8")) as BuyerRow[]);
    expect(toHex(buildBuyerTree(coin, coin.range, buyers).id), coin.code).toBe(coin.entry);
  }
});
