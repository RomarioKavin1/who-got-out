// Everything we can say about one coin.
import { type Asset, assetKey } from "./asset.ts";
import { type Buyer, tally } from "./figures.ts";
import { type CoinProfile, confirmDomain, fetchProfile, fetchTrades, HORIZON } from "./horizon.ts";
import { type KnownCoin, namesakeOf } from "./known.ts";
import { type Snapshot, snapshotTotals, type Totals, totalsOf } from "./snapshot.ts";

export type Money =
  | {
      state: "counted";
      totals: Totals;
      since: string;
      until: string;
      live: boolean;
      /** Everyone who bought. For measured coins they load separately, through `CoinData.buyers`. */
      buyers?: Buyer[];
    }
  /** More trades than we add up in a browser. No limit if we knew without counting. */
  | { state: "too-many"; limit?: number }
  | { state: "no-trades" };

export interface CoinReport {
  asset: Asset;
  profile: CoinProfile;
  domainConfirmed: boolean | null;
  money: Money;
  namesake?: KnownCoin;
  /** Set for coins we have measured and published: where their buyers can speak. */
  snapshot?: Snapshot;
}

export interface CoinData {
  snapshots: readonly Snapshot[];
  known: readonly KnownCoin[];
  /** Loads a measured coin's buyers. */
  buyers?: (coin: Asset) => Promise<Buyer[]>;
}

/** 200 trades each. Counting more would hammer Horizon, which limits each visitor's requests. */
const MAX_PAGES = 15;

export const findSnapshot = (asset: Asset, data: CoinData) => data.snapshots.find((s) => assetKey(s) === assetKey(asset));

/** From our own measurements: instant, no network. */
export function snapshotReport(s: Snapshot, data: CoinData): CoinReport {
  return {
    asset: { code: s.code, issuer: s.issuer },
    profile: s.profile,
    domainConfirmed: s.domainConfirmed,
    money: { state: "counted", totals: snapshotTotals(s), since: s.since, until: s.until, live: false },
    namesake: namesakeOf(s, data.known),
    snapshot: s,
  };
}

/** For badges, which appear without anyone asking: fewer requests, and none to a server the issuer picked. */
export const quickReport = (asset: Asset, data: CoinData) => liveReport(asset, data, undefined, true);
const QUICK_PAGES = 5;

/** From public data, right now. Null if there's no such coin. */
export async function liveReport(asset: Asset, data: CoinData, signal?: AbortSignal, quick = false): Promise<CoinReport | null> {
  const profile = await fetchProfile(asset, HORIZON, signal);
  if (!profile) return null;
  // A widely held coin has far too many trades to count, so don't start.
  const widelyHeld = data.known.find((k) => assetKey(k) === assetKey(asset));
  const maxPages = quick ? QUICK_PAGES : MAX_PAGES;
  const [money, domainConfirmed] = await Promise.all([
    widelyHeld ? ({ state: "too-many" } as const) : countNow(asset, maxPages, signal),
    quick ? (widelyHeld?.domain !== undefined && widelyHeld.domain === profile.homeDomain) || null : profile.homeDomain ? confirmDomain(asset, profile.homeDomain, signal) : null,
  ]);
  return { asset, profile, domainConfirmed, money, namesake: namesakeOf(asset, data.known), snapshot: findSnapshot(asset, data) };
}

async function countNow(asset: Asset, maxPages: number, signal?: AbortSignal): Promise<Money> {
  const { trades, complete } = await fetchTrades(asset, { maxPages, signal });
  if (!complete) return { state: "too-many", limit: maxPages * 200 };
  const first = trades[0];
  if (!first) return { state: "no-trades" };
  const figures = tally(trades);
  return { state: "counted", totals: totalsOf(figures), since: first.time, until: new Date().toISOString(), live: true, buyers: figures.buyers };
}
