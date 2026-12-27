// Reads public Stellar data from Horizon.
import { type Asset, assetKey, toStroops } from "./asset.ts";
import type { Range } from "./buyer-tree.ts";
import type { Trade } from "./figures.ts";
import { listedCoins } from "./toml.ts";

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

/** Gives up when the caller does, or after `ms`. */
const within = (ms: number, signal?: AbortSignal) => AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]);

/** GET with a few retries when the server is busy. Returns null for 404. */
export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: within(20_000, signal) }).catch((e: Error) => {
      throw e.name === "TimeoutError" ? new Error("Stellar's public data server isn't answering. Try again in a minute.") : e;
    });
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
  // One page past the limit shows whether there really are more trades.
  for (let page = 0; ; page++) {
    const body = await getJson<Page<TradeRecord>>(`${o.horizon ?? HORIZON}/trades?${query}`, o.signal);
    const records = body?._embedded.records ?? [];
    if (page === o.maxPages) return { trades, complete: records.length === 0 };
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
  /** Accounts set up to hold the coin. Some may hold none of it. */
  holders: number;
  /** The website the issuer claims. Anyone can claim any domain; see `confirmDomain`. */
  homeDomain?: string;
  /** What the issuer can do to coins in other people's accounts. */
  issuerPower: "can freeze and take back" | "can freeze" | "could turn on freezing" | "issuer account gone" | "none, locked";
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
        : a.flags.auth_immutable
          ? "none, locked"
          : account
            ? "could turn on freezing"
            : "issuer account gone",
  };
}

/** Coins issued by an account. Empty for an ordinary account. */
export async function fetchIssued(account: string, horizon = HORIZON, signal?: AbortSignal): Promise<Asset[]> {
  const page = await getJson<Page<AssetRecord>>(`${horizon}/assets?asset_issuer=${account}&limit=200`, signal);
  return (page?._embedded.records ?? []).map((r) => ({ code: r.asset_code, issuer: r.asset_issuer }));
}

/**
 * Whether a domain's own stellar.toml lists this exact coin. This is what stops a fake "USDC" from
 * borrowing circle.com's name: anyone can claim a domain, only its owner can confirm it.
 * Returns null when the file can't be read. The issuer picks the domain, so expect a server that
 * never answers, or never stops.
 */
export async function confirmDomain(asset: Asset, domain: string, signal?: AbortSignal): Promise<boolean | null> {
  // Real domains end in letters. This leaves out IP addresses and names
  // that only mean something on the visitor's own network, such as their router's.
  if (!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(domain) || /\.(local|localhost|internal|lan|home|test)$/i.test(domain)) return null;
  try {
    const res = await fetch(`https://${domain}/.well-known/stellar.toml`, { signal: within(5_000, signal), credentials: "omit" });
    if (!res.ok || !res.body) return null;
    return listedCoins(await readUpTo(TOML_LIMIT, res.body)).some((a) => assetKey(a) === assetKey(asset));
  } catch {
    return null;
  }
}

/** SEP-1 caps the file at 100 KB. */
const TOML_LIMIT = 100 * 1024;

async function readUpTo(limit: number, body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (let size = 0; size < limit; ) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text;
}
