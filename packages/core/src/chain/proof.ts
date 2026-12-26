// Semaphore proofs, encoded the way the contract reads them.
import { Group } from "@semaphore-protocol/group";
import { Identity } from "@semaphore-protocol/identity";
import { generateProof, unpackGroth16Proof } from "@semaphore-protocol/proof";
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

/** Proves that one of `members` makes this statement. `members` must be in joining order. */
export async function proveVoice(
  identity: Identity,
  members: readonly bigint[],
  voice: Voice,
  files?: ProvingFiles,
): Promise<VoiceProof> {
  // Same bytes as `small_message` in contracts/voices/src/semaphore.rs.
  const message = (voice.underTen ? 256n : 0n) + BigInt(voice.statement);
  const p = await generateProof(identity, new Group([...members]), message, toBigInt(voice.entry), DEPTH, files);
  const { pi_a, pi_b, pi_c } = unpackGroth16Proof(p.points);
  return {
    root: BigInt(p.merkleTreeRoot),
    nullifier: field(p.nullifier),
    a: concat(field(pi_a[0]!), field(pi_a[1]!)),
    b: concat(field(pi_b[0]![1]!), field(pi_b[0]![0]!), field(pi_b[1]![1]!), field(pi_b[1]![0]!)),
    c: concat(field(pi_c[0]!), field(pi_c[1]!)),
  };
}
