// The buyer tree, byte for byte as contracts/voices/src/tree.rs hashes it.
import { sha256 } from "@noble/hashes/sha2.js";
import { type Asset, addressBytes } from "./asset.ts";
import type { Buyer } from "./figures.ts";

const TAG = { leaf: 0, node: 1, subject: 2, entry: 3 } as const;

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Big-endian unsigned integer of a fixed size. */
export function uint(value: bigint | number, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let v = BigInt(value);
  for (let i = size - 1; i >= 0; i--, v >>= 8n) out[i] = Number(v & 0xffn);
  return out;
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function fromHex(h: string): Uint8Array {
  return Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
}

const hash = (tag: number, ...parts: Uint8Array[]) => sha256(concat(Uint8Array.of(tag), ...parts));

/** XDR of an account address held in a contract value. */
function addressXdr(account: string): Uint8Array {
  const key = addressBytes(account);
  if (!key) throw new Error(`Not a Stellar account: ${account}`);
  return concat(uint(18, 4), uint(0, 4), uint(0, 4), key);
}

/** XDR of a byte string held in a contract value: type, length, padded data. */
function bytesXdr(data: Uint8Array): Uint8Array {
  return concat(uint(13, 4), uint(data.length, 4), data, new Uint8Array((4 - (data.length % 4)) % 4));
}

function compare(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

/** Ledgers `from` up to, not including, `to`. */
export interface Range {
  from: number;
  to: number;
}

export interface BuyerTree {
  /** The entry id the contract gives this data. */
  id: Uint8Array;
  root: Uint8Array;
  size: number;
  /** Sibling hashes from an account's line up to the root, or null if it isn't a buyer. */
  path(account: string): Uint8Array[] | null;
}

export function buildBuyerTree(asset: Asset, range: Range, buyers: readonly Buyer[]): BuyerTree {
  if (!buyers.length) throw new Error("A buyer tree needs at least one buyer");
  const subject = hash(
    TAG.subject,
    bytesXdr(new TextEncoder().encode(asset.code)),
    addressXdr(asset.issuer),
    uint(range.from, 4),
    uint(range.to, 4),
  );
  const index = new Map(buyers.map((b, i) => [b.account, i]));
  const levels: Uint8Array[][] = [
    buyers.map((b) => hash(TAG.leaf, subject, addressXdr(b.account), uint(b.paid, 16), uint(b.back, 16))),
  ];
  for (let level = levels[0]!; level.length > 1; levels.push(level)) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i]!;
      const b = level[i + 1];
      // A node without a sibling moves up unchanged.
      next.push(b ? hash(TAG.node, ...(compare(a, b) < 0 ? [a, b] : [b, a])) : a);
    }
    level = next;
  }
  const root = levels.at(-1)![0]!;
  return {
    id: hash(TAG.entry, subject, root),
    root,
    size: buyers.length,
    path(account) {
      let i = index.get(account);
      if (i === undefined) return null;
      const path: Uint8Array[] = [];
      for (const level of levels.slice(0, -1)) {
        const sibling = level[i ^ 1];
        if (sibling) path.push(sibling);
        i >>= 1;
      }
      return path;
    },
  };
}
