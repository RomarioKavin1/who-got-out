// Measured figures for a coin, small enough to ship with the website and extension.
import type { Asset } from "./asset.ts";
import type { Range } from "./buyer-tree.ts";
import type { Figures } from "./figures.ts";
import type { CoinProfile } from "./horizon.ts";

export interface Snapshot extends Asset {
  range: Range;
  /** When the range starts (first trade) and ends. */
  since: string;
  until: string;
  buyers: number;
  underTen: number;
  out: number;
  trades: number;
  /** XLM in stroops, as strings because JSON has no big integers. */
  paid: string;
  back: string;
  received: string;
  topSeller?: { account: string; received: string };
  profile: CoinProfile;
  /** Whether the issuer's claimed website lists the coin. Null if it couldn't be read. */
  domainConfirmed: boolean | null;
  /** Entry in the Voices contract for exactly this range. */
  entry: string;
}

export type Totals = Pick<Figures, "paid" | "back" | "received" | "underTen" | "out" | "trades" | "topSeller"> & { buyers: number };

export const totalsOf = (f: Figures): Totals => ({ ...f, buyers: f.buyers.length });

export function snapshotTotals(s: Snapshot): Totals {
  return {
    buyers: s.buyers,
    underTen: s.underTen,
    out: s.out,
    trades: s.trades,
    paid: BigInt(s.paid),
    back: BigInt(s.back),
    received: BigInt(s.received),
    topSeller: s.topSeller && { account: s.topSeller.account, received: BigInt(s.topSeller.received) },
  };
}
