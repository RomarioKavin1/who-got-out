// Reads public Stellar data from Horizon.
import { type Asset, toStroops } from "./asset.ts";
import type { Range } from "./buyer-tree.ts";
import type { Trade } from "./figures.ts";

export const HORIZON = "https://horizon.stellar.org";
export const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";

export class HorizonError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(status === 429 ? "Stellar's public data server is busy. Try again in a minute." : `Stellar's data server answered ${status}.`);
    this.status = status;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with a few retries when the server is busy. Returns null for 404. */
export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 404) return null;
    if (attempt === 3 || (res.status !== 429 && res.status < 500)) throw new HorizonError(res.status);
    await sleep(1000 * 2 ** attempt);
  }
}

const assetType = (code: string) => (code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12");

interface TradeRecord {
  id: string;
  paging_token: string;
  ledger_close_time: string;
  base_account?: string;
  base_amount: string;
  counter_account?: string;
  counter_amount: string;
}
interface Page<T> {
  _embedded: { records: T[] };
}

export interface TradeHistory {
  trades: Trade[];
  /** False when the coin has more trades than `maxPages` allowed. */
  complete: boolean;
}

export interface TradeOptions {
  horizon?: string;
  range?: Range;
  /** 200 trades per page. */
  maxPages?: number;
  signal?: AbortSignal;
  onPage?: (tradesSoFar: number) => void;
}

/** A trade's id starts with its operation id, whose top 32 bits are the ledger. */
const ledgerOf = (id: string) => Number(BigInt(id.split("-")[0]!) >> 32n);
const cursorAt = (ledger: number) => (BigInt(ledger) << 32n).toString();

/** Every trade of a coin for XLM, oldest first. */
export async function fetchTrades(asset: Asset, o: TradeOptions = {}): Promise<TradeHistory> {
  const query = new URLSearchParams({
    base_asset_type: assetType(asset.code),
    base_asset_code: asset.code,
    base_asset_issuer: asset.issuer,
    counter_asset_type: "native",
    order: "asc",
    limit: "200",
  });
  if (o.range) query.set("cursor", cursorAt(o.range.from));
  const trades: Trade[] = [];
  for (let page = 0; page < (o.maxPages ?? Infinity); page++) {
    const body = await getJson<Page<TradeRecord>>(`${o.horizon ?? HORIZON}/trades?${query}`, o.signal);
    const records = body?._embedded.records ?? [];
    for (const r of records) {
      const ledger = ledgerOf(r.id);
      if (o.range && ledger >= o.range.to) return { trades, complete: true };
      trades.push({
        ledger,
        time: r.ledger_close_time,
        seller: r.base_account,
        buyer: r.counter_account,
        coin: toStroops(r.base_amount),
        xlm: toStroops(r.counter_amount),
      });
    }
    o.onPage?.(trades.length);
    if (records.length < 200) return { trades, complete: true };
    query.set("cursor", records.at(-1)!.paging_token);
  }
  return { trades, complete: false };
}

interface AssetRecord {
  asset_code: string;
  asset_issuer: string;
  accounts: { authorized: number };
  flags: { auth_revocable: boolean; auth_clawback_enabled: boolean; auth_immutable: boolean };
}
interface AccountRecord {
  home_domain?: string;
}

export interface CoinProfile {
  holders: number;
  /** The website the issuer claims. Anyone can claim any domain; see `confirmDomain`. */
  homeDomain?: string;
  /** What the issuer can do to coins people already hold. */
  issuerPower: "can freeze and take back" | "can freeze" | "could turn on freezing" | "none, locked";
}

/** Facts about a coin, or null if it doesn't exist on this network. */
export async function fetchProfile(asset: Asset, horizon = HORIZON, signal?: AbortSignal): Promise<CoinProfile | null> {
  const [assets, account] = await Promise.all([
    getJson<Page<AssetRecord>>(`${horizon}/assets?asset_code=${asset.code}&asset_issuer=${asset.issuer}`, signal),
    getJson<AccountRecord>(`${horizon}/accounts/${asset.issuer}`, signal),
  ]);
  const a = assets?._embedded.records[0];
  if (!a) return null;
  return {
    holders: a.accounts.authorized,
    homeDomain: account?.home_domain || undefined,
    issuerPower: a.flags.auth_clawback_enabled
      ? "can freeze and take back"
      : a.flags.auth_revocable
        ? "can freeze"
        : a.flags.auth_immutable || !account
          ? "none, locked"
          : "could turn on freezing",
  };
}

/** Coins issued by an account. Empty for an ordinary account. */
export async function fetchIssued(account: string, horizon = HORIZON, signal?: AbortSignal): Promise<Asset[]> {
  const page = await getJson<Page<AssetRecord>>(`${horizon}/assets?asset_issuer=${account}&limit=20`, signal);
  return (page?._embedded.records ?? []).map((r) => ({ code: r.asset_code, issuer: r.asset_issuer }));
}

/** Coins that share a name, most widely held first (from the first 200 Horizon returns). */
export async function fetchNamesakes(code: string, horizon = HORIZON, signal?: AbortSignal): Promise<(Asset & { holders: number })[]> {
  const page = await getJson<Page<AssetRecord>>(`${horizon}/assets?asset_code=${code}&limit=200`, signal);
  return (page?._embedded.records ?? [])
    .map((r) => ({ code: r.asset_code, issuer: r.asset_issuer, holders: r.accounts.authorized }))
    .sort((a, b) => b.holders - a.holders);
}

/**
 * Whether a domain's own stellar.toml lists this exact coin. This is what stops a fake "USDC" from
 * borrowing circle.com's name: anyone can claim a domain, only its owner can confirm it.
 * Returns null when the file can't be read.
 */
export async function confirmDomain(asset: Asset, domain: string, signal?: AbortSignal): Promise<boolean | null> {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) return null;
  try {
    const res = await fetch(`https://${domain}/.well-known/stellar.toml`, { signal, credentials: "omit" });
    if (!res.ok) return null;
    return tomlLists(await res.text(), asset);
  } catch {
    return null;
  }
}

/** Looks for a `[[CURRENCIES]]` block holding both the code and the issuer. */
export function tomlLists(toml: string, asset: Asset): boolean {
  return toml
    .split(/^\s*\[\[/m)
    .filter((block) => block.startsWith("CURRENCIES"))
    .some((block) => {
      const value = (key: string) => new RegExp(`^\\s*${key}\\s*=\\s*["']([^"']*)["']`, "m").exec(block)?.[1];
      return value("code") === asset.code && value("issuer") === asset.issuer;
    });
}
