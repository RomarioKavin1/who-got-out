// Semaphore proofs, encoded the way the contract reads them.
import { Identity } from "@semaphore-protocol/identity";
import { generateProof, unpackGroth16Proof } from "@semaphore-protocol/proof";
import { poseidon2 } from "poseidon-lite/poseidon2";
import { concat, uint } from "../buyer-tree.ts";
import type { Statement } from "../statements.ts";

export { Identity };

/** Must match DEPTH in contracts/voices/src/tree.rs. */
const DEPTH = 12;

/** Where the proving files are. Without this, Semaphore downloads them from its own server. */
export interface ProvingFiles {
  wasm: string;
  zkey: string;
}

export interface VoiceProof {
  root: bigint;
  nullifier: Uint8Array;
  a: Uint8Array;
  b: Uint8Array;
  c: Uint8Array;
}

export interface Voice {
  /** The entry this voice belongs to. */
  entry: Uint8Array;
  /** The speaker's group: true if they got back under 10%. */
  underTen: boolean;
  statement: Statement;
}

const field = (n: string | bigint) => uint(BigInt(n), 32);
const toBigInt = (b: Uint8Array) => b.reduce((n, x) => (n << 8n) | BigInt(x), 0n);

/** A member's place in their group: the nodes beside their path to the root. */
export interface MemberPath {
  root: bigint;
  leaf: bigint;
  index: number;
  siblings: bigint[];
}

/**
 * The group's tree, exactly as `MemberTree` in contracts/voices/src/tree.rs builds it: always DEPTH
 * levels, with zeros in the empty places. Semaphore's own `Group` leaves those out.
 */
export function memberPath(members: readonly bigint[], index: number): MemberPath {
  const siblings: bigint[] = [];
  let level = [...members];
  let empty = 0n;
  for (let i = index, depth = 0; depth < DEPTH; depth++, i >>= 1) {
    siblings.push(level[i ^ 1] ?? empty);
    level = Array.from({ length: Math.ceil(level.length / 2) }, (_, k) => poseidon2([level[2 * k]!, level[2 * k + 1] ?? empty]));
    empty = poseidon2([empty, empty]);
  }
  return { root: level[0]!, leaf: members[index]!, index, siblings };
}

/** Proves that one of `members` makes this statement. `members` must be in joining order. */
export function proveVoice(identity: Identity, members: readonly bigint[], voice: Voice, files?: ProvingFiles): Promise<VoiceProof> {
  const index = members.indexOf(identity.commitment);
  if (index < 0) throw new Error("This identity hasn't joined the group.");
  return proveAt(identity, memberPath(members, index), voice, files);
}

export async function proveAt(identity: Identity, path: MemberPath, voice: Voice, files?: ProvingFiles): Promise<VoiceProof> {
  // Same bytes as `small_message` in contracts/voices/src/semaphore.rs.
  const message = (voice.underTen ? 256n : 0n) + BigInt(voice.statement);
  const p = await generateProof(identity, path, message, toBigInt(voice.entry), DEPTH, files);
  const { pi_a, pi_b, pi_c } = unpackGroth16Proof(p.points);
  return {
    root: BigInt(p.merkleTreeRoot),
    nullifier: field(p.nullifier),
    a: concat(field(pi_a[0]!), field(pi_a[1]!)),
    b: concat(field(pi_b[0]![1]!), field(pi_b[0]![0]!), field(pi_b[1]![1]!), field(pi_b[1]![0]!)),
    c: concat(field(pi_c[0]!), field(pi_c[1]!)),
  };
}
