// What a coin would fetch right now, and what changed since you last looked. Nothing here buys or sells.
import { type Asset, assetKey, toStroops } from "./asset.ts";
import { type CoinProfile, fetchProfile, getJson, HORIZON } from "./horizon.ts";

/** The most one amount turns into on Stellar's exchange, or null if there's no way to trade all of it. */
async function quote(from: Asset | null, amount: string, to: Asset | null, signal?: AbortSignal): Promise<string | null> {
  const source: Record<string, string> = from
    ? { source_asset_type: from.code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12", source_asset_code: from.code, source_asset_issuer: from.issuer }
    : { source_asset_type: "native" };
  const query = new URLSearchParams({ ...source, source_amount: amount, destination_assets: to ? assetKey(to) : "native" });
  const page = await getJson<{ _embedded: { records: { destination_amount: string }[] } }>(`${HORIZON}/paths/strict-send?${query}`, signal);
  const amounts = (page?._embedded.records ?? []).map((r) => r.destination_amount);
  return amounts.sort((a, b) => Number(b) - Number(a))[0] ?? null;
}

const FEE_UNITS = 10_000n;
/** What a pool pays out for `paid`, by Stellar's own formula. All in stroops. */
const poolPays = (paid: bigint, from: bigint, to: bigint, fee: bigint) => {
  const net = paid * (FEE_UNITS - fee);
  return (to * net) / (from * FEE_UNITS + net);
};

/**
 * What a pool pays for coins just bought from it. Buying raises its price, which a quote for selling
 * can't know about. Null if the coins didn't come straight from the pool.
 */
async function poolBuysBack(asset: Asset, xlm: string, bought: string, signal?: AbortSignal): Promise<string | null> {
  type Pool = { fee_bp: number; reserves: { asset: string; amount: string }[] };
  const query = new URLSearchParams({ reserves: `native,${assetKey(asset)}` });
  const page = await getJson<{ _embedded: { records: Pool[] } }>(`${HORIZON}/liquidity_pools?${query}`, signal);
  const pool = page?._embedded.records[0];
  if (!pool) return null;
  const [spent, got, fee] = [toStroops(xlm), toStroops(bought), BigInt(pool.fee_bp)];
  const reserve = (isXlm: boolean) => toStroops(pool.reserves.find((r) => (r.asset === "native") === isXlm)!.amount);
  const [xlmIn, coinsIn] = [reserve(true), reserve(false)];
  if (!xlmIn || !coinsIn || poolPays(spent, xlmIn, coinsIn, fee) !== got) return null;
  return `${Number(poolPays(got, coinsIn - got, xlmIn + spent, fee)) / 1e7}`;
}

/**
 * What you'd have left if you bought with this much XLM and sold straight back, at today's prices on
 * Stellar's exchange. Null if this much can't be spent on it there; zero if it all can't be sold again.
 */
export async function roundTrip(asset: Asset, xlm: string, signal?: AbortSignal): Promise<string | null> {
  const bought = await quote(null, xlm, asset, signal);
  if (!bought) return null;
  const [sold, pool] = await Promise.all([quote(asset, bought, null, signal), poolBuysBack(asset, xlm, bought, signal)]);
  return Number(pool) > Number(sold) ? pool : (sold ?? "0");
}

export type Exit =
  | { state: "no-account" }
  /** Sold, sent away, or put into a pool. */
  | { state: "empty" }
  /** The issuer froze it there, or never approved the account. */
  | { state: "blocked"; coins: string }
  /** `xlm` is null when it can't all be sold at once. */
  | { state: "holds"; coins: string; xlm: string | null };

/** What one account still has of a coin, and what selling all of it would bring right now. */
export async function exitNow(asset: Asset, account: string, signal?: AbortSignal): Promise<Exit> {
  type Balance = { balance: string; asset_code?: string; asset_issuer?: string; is_authorized?: boolean };
  const found = await getJson<{ balances: Balance[] }>(`${HORIZON}/accounts/${account}`, signal);
  if (!found) return { state: "no-account" };
  const line = found.balances.find((b) => b.asset_code === asset.code && b.asset_issuer === asset.issuer);
  if (!line || Number(line.balance) === 0) return { state: "empty" };
  if (line.is_authorized === false) return { state: "blocked", coins: line.balance };
  return { state: "holds", coins: line.balance, xlm: await quote(asset, line.balance, null, signal) };
}

/** What a coin looked like at one moment, for someone keeping an eye on it. */
export interface Reading {
  at: number;
  /** What's left of `WATCH_XLM`, as `roundTrip` gives it. */
  left: string | null;
  issuerPower: CoinProfile["issuerPower"];
}
export const WATCH_XLM = "100";

export async function readCoin(asset: Asset, signal?: AbortSignal): Promise<Reading> {
  const [left, profile] = await Promise.all([roundTrip(asset, WATCH_XLM, signal), fetchProfile(asset, HORIZON, signal)]);
  if (!profile) throw new Error(`${asset.code} no longer exists on Stellar.`);
  return { at: Date.now(), left, issuerPower: profile.issuerPower };
}
