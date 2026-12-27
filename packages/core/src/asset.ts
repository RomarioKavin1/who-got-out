// Asset and address basics, without the Stellar SDK so the extension's page scanner stays small.

export interface Asset {
  code: string;
  issuer: string;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const VERSION = { G: 6 << 3, C: 2 << 3 } as const;

function base32Decode(text: string): Uint8Array | null {
  const out = new Uint8Array(Math.floor((text.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let n = 0;
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    value = ((value << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (value >> bits) & 0xff;
    }
  }
  return out;
}

function crc16(bytes: Uint8Array): number {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** The 32 key bytes of a G… or C… address, or null if the checksum is wrong. */
export function addressBytes(address: string, kind: "G" | "C" = "G"): Uint8Array | null {
  if (address.length !== 56 || address[0] !== kind) return null;
  const raw = base32Decode(address);
  if (!raw || raw[0] !== VERSION[kind]) return null;
  const crc = crc16(raw.subarray(0, 33));
  if (raw[33] !== (crc & 0xff) || raw[34] !== crc >> 8) return null;
  return raw.slice(1, 33);
}

export const isAccount = (s: string) => addressBytes(s, "G") !== null;

export const isCode = (s: string) => /^[A-Za-z0-9]{1,12}$/.test(s);

/** `CODE:ISSUER`, the usual way to write a Stellar asset. */
export const assetKey = (a: Asset) => `${a.code}:${a.issuer}`;

export function parseAsset(text: string): Asset | null {
  const m = /^([A-Za-z0-9]{1,12})[:-](G[A-Z2-7]{55})(?:-[12])?$/.exec(text.trim());
  return m && isAccount(m[2]!) ? { code: m[1]!, issuer: m[2]! } : null;
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const STROOPS = 10_000_000n;

/** Horizon amounts are decimal strings with up to 7 places. Exact, unlike floats. */
export function toStroops(amount: string): bigint {
  const [whole = "0", part = ""] = amount.split(".");
  return BigInt(whole) * STROOPS + BigInt(part.padEnd(7, "0"));
}

/** Whole XLM from 1 up, two decimals below that. */
export function formatXlm(stroops: bigint, locale = "en"): string {
  const xlm = Number(stroops) / 1e7;
  if (xlm > 0 && xlm < 0.01) return "under 0.01";
  // Rounded down, so nobody reads "40" and is then told they paid less than 40.
  return xlm.toLocaleString(locale, { maximumFractionDigits: xlm < 100 ? 2 : 0, roundingMode: "floor" } as Intl.NumberFormatOptions);
}

/** A share such as "0.4%", never rounded to a misleading 0% or 100%. */
export function formatShare(part: bigint, whole: bigint): string {
  if (whole === 0n || part === 0n) return "0%";
  const pct = Number((part * 1_000_000n) / whole) / 10_000;
  if (pct < 0.1) return "under 0.1%";
  if (pct < 10) return `${pct.toFixed(1).replace(/\.0$/, "")}%`;
  if (pct > 99 && pct < 100) return "over 99%";
  return `${Math.round(pct).toLocaleString("en")}%`;
}
