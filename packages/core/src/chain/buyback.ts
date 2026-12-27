// Talks to the Buyback contract: asking someone to promise a price, and holding them to it.
import type { xdr } from "@stellar/stellar-sdk";
import { nativeToScVal } from "@stellar/stellar-sdk";
import type { Asset } from "../asset.ts";
import { type Range, toHex } from "../buyer-tree.ts";
import { address, bool, bytes, ContractClient, i128, proofValue, Refusal, struct, u256, u32 } from "./client.ts";
import type { MemberProof } from "./proof.ts";

/** Same order as `Step` in contracts/buyback/src/lib.rs. */
const STEPS = ["asked", "promised", "held", "sold", "ended"] as const;
export type Step = (typeof STEPS)[number];

export interface Terms {
  asset: Asset;
  /** Stroops of the coin, and of XLM for all of them. */
  coins: bigint;
  price: bigint;
  /** Seconds to answer, then to buy and hand over, then to sell. */
  answerTime: number;
  buyTime: number;
  sellTime: number;
}

export interface Ask {
  id: number;
  buyer: string;
  asset: Asset;
  /** The coin's own contract. */
  coin: string;
  coins: bigint;
  price: bigint;
  askedAt: Date;
  buyTime: number;
  sellTime: number;
  step: Step;
  /** When the current step runs out. */
  deadline: Date;
  backer: string | null;
  proven: { entry: string; underTen: boolean; earlier: number } | null;
  /** Whether the contract has the coins. Frozen coins can stay with the buyer. */
  delivered: boolean;
}

/** A backer's proof that they bought the coin, with what identifies the buyer list. */
export interface Bought {
  range: Range;
  buyerRoot: Uint8Array;
  underTen: boolean;
  proof: MemberProof;
}

const u64 = (n: number) => nativeToScVal(BigInt(n), { type: "u64" });
const date = (seconds: bigint) => new Date(Number(seconds) * 1000);

export class BuybackClient extends ContractClient {
  // Calls. Build one, then `send` it.

  /** `id` is yours to pick; use a random one. */
  ask(id: number, buyer: string, t: Terms): xdr.Operation {
    const code = bytes(new TextEncoder().encode(t.asset.code));
    return this.contract.call("ask", u32(id), address(buyer), code, address(t.asset.issuer), i128(t.coins), i128(t.price), u64(t.answerTime), u64(t.buyTime), u64(t.sellTime));
  }

  promise(id: number, backer: string, bought?: Bought): xdr.Operation {
    const b =
      bought &&
      struct({
        from_ledger: u32(bought.range.from),
        to_ledger: u32(bought.range.to),
        buyer_root: bytes(bought.buyerRoot),
        under_ten: bool(bought.underTen),
        root: u256(bought.proof.root),
        nullifier: bytes(bought.proof.nullifier),
        proof: proofValue(bought.proof),
      });
    return this.contract.call("promise", u32(id), address(backer), b ?? nativeToScVal(null));
  }

  /** Every other step needs only the ask's number. */
  move(step: "hand_over" | "sell" | "take_back" | "end" | "collect", id: number): xdr.Operation {
    return this.contract.call(step, u32(id));
  }

  /** Null if there's no ask with this number. */
  async get(id: number): Promise<Ask | null> {
    let raw;
    try {
      raw = await this.read("get", u32(id));
    } catch (e) {
      if (e instanceof Refusal && e.reason === "UnknownAsk") return null;
      throw e;
    }
    const [proven] = raw.proven;
    return {
      id,
      buyer: raw.buyer,
      asset: { code: new TextDecoder().decode(raw.code), issuer: raw.issuer },
      coin: raw.coin,
      coins: raw.coins,
      price: raw.price,
      askedAt: date(raw.asked_at),
      buyTime: Number(raw.buy_time),
      sellTime: Number(raw.sell_time),
      step: STEPS[raw.step]!,
      deadline: date(raw.deadline),
      backer: raw.backer ?? null,
      proven: proven ? { entry: toHex(proven.entry), underTen: proven.under_ten, earlier: proven.earlier } : null,
      delivered: raw.delivered,
    };
  }
}
