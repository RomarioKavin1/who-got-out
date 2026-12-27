// Finds Stellar coins and accounts in text and links. No network, no page access: just strings.
import { type Asset, isAccount, parseAsset } from "./asset.ts";

export { type Asset, assetKey, isAccount } from "./asset.ts";
export { listedCoins } from "./toml.ts";

export type Found =
  | { kind: "asset"; asset: Asset }
  | { kind: "account"; account: string }
  /** A coin named without its issuer. Several coins can share a name, so this lists all we know. */
  | { kind: "name"; code: string; assets: Asset[] };

export type Match = Found & { start: number; end: number };

/** Coin names worth recognising on their own, with every coin we know by that name. */
export type NameList = ReadonlyMap<string, Asset[]>;

// An account id, optionally with a code in front. The lookarounds keep it from matching inside a
// longer string, such as a transaction hash or another chain's address.
const ACCOUNT = /(?<![A-Za-z0-9])(?:([A-Za-z0-9]{1,12})[:-])?(G[A-Z2-7]{55})(?![A-Za-z0-9])/g;
const WORD = /(?<![A-Za-z0-9_@./-])\$?([A-Za-z0-9]{1,12})(?![A-Za-z0-9_]|[./-][A-Za-z0-9])/g;

/** Words people put before an address ("Address:G…"). They aren't coins. */
const LABELS = /^(address|account|issuer|issued|asset|to|from|sender|receiver|recipient|wallet|destination|dest|memo|stellar|xlm|key|publickey|pubkey|id)$/i;
const SHORT_NAME = 6;
const NONE: NameList = new Map();

/**
 * Every match in a piece of text, in order. A wrong checksum is not a match. Set `asked` when someone
 * pasted the text to find coins in it: then short names count when written exactly like the coin, and
 * long ones in any case.
 */
export function scanText(text: string, names: NameList = NONE, asked = false): Match[] {
  const out: Match[] = [];
  // Cheap test first: this runs on every piece of text on every page.
  if (text.length >= 56 && text.includes("G")) {
    for (const m of text.matchAll(ACCOUNT)) {
      const [whole, code, account] = m;
      if (!isAccount(account!)) continue;
      const end = m.index + whole.length;
      // "alice:G…" is someone's address with a name beside it, so it's not for us to look up.
      const label = code && (LABELS.test(code) || (!asked && /^[a-z]+$/.test(code)));
      if (code && !label) out.push({ kind: "asset", asset: { code, issuer: account! }, start: m.index, end });
      else out.push({ kind: "account", account: account!, start: end - account!.length, end });
    }
  }
  if (names.size) {
    for (const m of text.matchAll(WORD)) {
      const code = m[1]!;
      const short = code.length <= SHORT_NAME;
      const listed = asked && !short ? [...names.keys()].find((n) => n.toLowerCase() === code.toLowerCase()) : code;
      const assets = listed && names.get(listed);
      // Short names double as ordinary words and initials (HOPE, JFK), so those need the $.
      if (short && !asked && !m[0].startsWith("$")) continue;
      const end = m.index + m[0].length;
      if (!assets || out.some((o) => m.index < o.end && end > o.start)) continue;
      out.push({ kind: "name", code: listed, assets, start: m.index, end });
    }
    out.sort((a, b) => a.start - b.start);
  }
  return out;
}

/** The coin or account a link points to, such as an explorer or exchange page. */
export function scanUrl(href: string): Found | null {
  if (!/G[A-Z2-7]{55}/.test(href)) return null;
  let parts: string[];
  try {
    const url = new URL(href);
    if (!/^https?:$/.test(url.protocol) || isTestNetwork(url)) return null;
    // Trading pages name two coins (…/XLM/CODE:ISSUER). Take the first real one.
    parts = decodeURIComponent(url.pathname + "/" + [...url.searchParams.values()].join("/") + "/" + url.hash).split(/[/#?&=]/);
  } catch {
    return null;
  }
  for (const p of parts) {
    const asset = parseAsset(p);
    if (asset) return { kind: "asset", asset };
  }
  const account = parts.find(isAccount);
  return account ? { kind: "account", account } : null;
}

const isTestNetwork = (url: URL) => /(^|[./-])(testnet|futurenet)([./-]|$)/.test(url.hostname + url.pathname);

/**
 * Whether a page is about Stellar. Coin names are ordinary words ("HOPE"), so names alone are only
 * recognised on such pages. Addresses need no such check: their checksum makes a false match
 * practically impossible.
 */
export const mentionsStellar = (text: string) => /\b(stellar (lumens?|network|blockchain|asset|dex|wallet)|XLM|soroban|lobstr|stellarx|stellarterm)\b/i.test(text);
