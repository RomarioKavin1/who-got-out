// Each measured coin's buyers, as saved in data/buyers: one line per account, [account, paid, back] in stroops.
import { type Asset, assetKey } from "./asset.ts";
import type { Buyer } from "./figures.ts";

export type BuyerRow = [account: string, paid: string, back: string];

export const buyerFile = (a: Asset) => `${assetKey(a).replace(":", "-")}.json`;
export const readBuyers = (rows: readonly BuyerRow[]): Buyer[] => rows.map(([account, paid, back]) => ({ account, paid: BigInt(paid), back: BigInt(back) }));
export const writeBuyers = (buyers: readonly Buyer[]) =>
  `[\n${buyers.map((b) => JSON.stringify([b.account, `${b.paid}`, `${b.back}`] satisfies BuyerRow)).join(",\n")}\n]\n`;
