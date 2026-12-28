// Talks to a contract: reading, sending, and explaining refusals. `VoicesClient` is here; `BuybackClient` is
// in buyback.ts.
import {
  Address,
  Contract,
  Keypair,
  Operation,
  rpc,
  scValToNative,
  type Transaction,
  TransactionBuilder,
  xdr,
  nativeToScVal,
  StrKey,
  Account,
} from "@stellar/stellar-sdk";
import type { Asset } from "../asset.ts";
import { type Range, toHex } from "../buyer-tree.ts";
import type { Buyer } from "../figures.ts";
import type { Statement } from "../statements.ts";
import type { MemberProof } from "./proof.ts";

export interface Network {
  passphrase: string;
  rpc: string;
  horizon: string;
  /** Gives new test accounts free test XLM. */
  friendbot: string;
}

export const TESTNET: Network = {
  passphrase: "Test SDF Network ; September 2015",
  rpc: "https://soroban-testnet.stellar.org",
  horizon: "https://horizon-testnet.stellar.org",
  friendbot: "https://friendbot.stellar.org",
};

/** Same numbers as `Error` in contracts/voices/src/lib.rs and contracts/buyback/src/lib.rs. No two are alike. */
export const REFUSALS = {
  1: ["UnknownEntry", "This buyer list hasn't been published."],
  2: ["BadRange", "The ledger range is empty."],
  3: ["NotABuyer", "That account and those amounts aren't in the buyer list."],
  4: ["AlreadyJoined", "This account has already joined."],
  5: ["BelowMinimum", "Only buyers who paid at least 40 XLM can speak."],
  6: ["GroupFull", "This group is full."],
  7: ["BadCommitment", "The anonymous identity isn't valid."],
  8: ["BadStatement", "There's no such statement."],
  9: ["UnknownRoot", "The proof wasn't made with this group."],
  10: ["BadProof", "The proof doesn't match this statement, group and coin."],
  11: ["AlreadyPosted", "This buyer has already spoken."],
  101: ["UnknownAsk", "Nobody has asked this."],
  102: ["BadTerms", "An amount or a time limit isn't possible."],
  103: ["WrongStep", "It's not at the step where that can be done."],
  104: ["TooLate", "The time for this is over."],
  105: ["TooEarly", "The buyer still has time, so the money stays locked."],
  106: ["NotEnoughCoins", "The buyer doesn't have all the coins."],
  107: ["NotProven", "The proof isn't from a buyer of this coin, for this promise."],
  108: ["NumberTaken", "Somebody else's question has this number. Try again."],
  109: ["CannotHoldCoin", "A contract can't hold this coin, because of its issuer's settings or because the issuer's account is gone."],
} as const;

export type RefusalCode = keyof typeof REFUSALS;

/** The contract said no. */
export class Refusal extends Error {
  readonly code: RefusalCode;
  readonly reason: string;
  constructor(code: RefusalCode) {
    super(REFUSALS[code][1]);
    this.code = code;
    this.reason = REFUSALS[code][0];
  }
}

export interface Signer {
  address: string;
  sign(tx: Transaction): Promise<Transaction>;
}

export function keypairSigner(k: Keypair): Signer {
  return {
    address: k.publicKey(),
    async sign(tx) {
      tx.sign(k);
      return tx;
    },
  };
}

export interface Group {
  members: number;
  /** Counts for statements 1, 2 and 3. */
  voices: [number, number, number];
}
export interface Summary {
  asset: Asset;
  range: Range;
  buyerRoot: string;
  underTen: Group;
  tenOrMore: Group;
}

type Call = xdr.Operation;
export type Simulation = rpc.Api.SimulateTransactionSuccessResponse;
export interface Sent {
  hash: string;
  value: xdr.ScVal | undefined;
  /** Reusable as a resource estimate; see `sendExpectingRefusal`. */
  simulation: Simulation;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The public RPC server sheds load by refusing calls. Those are safe to repeat; other errors aren't ours to hide. */
async function patiently<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (e) {
      const { message = "", code } = e as { message?: string; code?: number };
      const busy = code === -32004 || /queue full|retry later|status code (429|502|503|504)|fetch failed|Failed to fetch/i.test(message);
      if (!busy) throw e;
      if (attempt === 6) throw new Error("The test network is busy. Try again in a minute.");
      await sleep(1000 * 1.7 ** attempt);
    }
  }
}
export const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(b);
export const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const u256 = (n: bigint) => nativeToScVal(n, { type: "u256" });
export const address = (a: string) => new Address(a).toScVal();
export const bool = (b: boolean) => xdr.ScVal.scvBool(b);
/** Contract structs are maps with sorted keys. */
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: fields[k]! })),
  );

const FEE = "1000000"; // up to 0.1 XLM on top of the resource fee; the network charges what's needed
/** Reads need a source account in the envelope, but it's never checked or charged. */
const READER = new Account(StrKey.encodeEd25519PublicKey(new Uint8Array(32)), "0");
const MEMBERS_PER_READ = 80;

function refusalIn(text: string): Refusal | null {
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(text)?.[1]);
  return code in REFUSALS ? new Refusal(code as RefusalCode) : null;
}

/** A proof as both contracts take it. */
export const proofValue = (p: MemberProof) => struct({ a: bytes(p.a), b: bytes(p.b), c: bytes(p.c) });

export class ContractClient {
  readonly contractId: string;
  readonly network: Network;
  readonly server: rpc.Server;
  protected readonly contract: Contract;

  constructor(contractId: string, network: Network = TESTNET) {
    this.contractId = contractId;
    this.network = network;
    this.server = new rpc.Server(network.rpc);
    this.contract = new Contract(contractId);
  }

  protected async read(method: string, ...args: xdr.ScVal[]): Promise<any> {
    const s = await this.#simulate(this.#build(READER, [this.contract.call(method, ...args)]));
    return scValToNative(s.result!.retval);
  }

  // Sending

  #build(source: Account, calls: Call[]): Transaction {
    const b = new TransactionBuilder(source, { fee: FEE, networkPassphrase: this.network.passphrase });
    for (const c of calls) b.addOperation(c);
    return b.setTimeout(120).build();
  }

  async #simulate(tx: Transaction): Promise<Simulation> {
    const s = await patiently(() => this.server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(s)) throw refusalIn(s.error) ?? new Error(`The network couldn't run this: ${s.error.split("\n")[0]}`);
    return s;
  }

  /** What a call would do, without sending it. */
  simulate(call: Call): Promise<Simulation> {
    return this.#simulate(this.#build(READER, [call]));
  }

  /** Runs a contract call. Throws a `Refusal` if the contract says no, before anything is sent. */
  async send(call: Call, signer: Signer): Promise<Sent> {
    const tx = this.#build(await patiently(() => this.server.getAccount(signer.address)), [call]);
    const simulation = await this.#simulate(tx);
    const { hash, result } = await this.#submit(await signer.sign(rpc.assembleTransaction(tx, simulation).build()));
    if (result.status !== "SUCCESS") throw new Error(`Transaction ${hash} failed`);
    return { hash, value: result.returnValue, simulation };
  }

  /** Classic operations: creating accounts, trading. */
  async sendClassic(operations: Call[], signers: Keypair[]): Promise<{ hash: string; ledger: number }> {
    const tx = this.#build(await patiently(() => this.server.getAccount(signers[0]!.publicKey())), operations);
    tx.sign(...signers);
    const { hash, result } = await this.#submit(tx);
    if (result.status !== "SUCCESS") throw new Error(`Transaction ${hash} failed`);
    return { hash, ledger: result.ledger };
  }

  /**
   * Sends a call the contract should refuse, so the refusal is on the public ledger with a hash.
   * Such a call can't be simulated, so it borrows its resource limits from `like`, an accepted call of
   * the same kind. Returns the reason recorded on the ledger, or null if it failed some other way.
   */
  async sendExpectingRefusal(call: Call, signer: Signer, like: Simulation): Promise<{ hash: string; refusal: Refusal | null }> {
    const tx = this.#build(await patiently(() => this.server.getAccount(signer.address)), [call]);
    const { hash, result } = await this.#submit(await signer.sign(rpc.assembleTransaction(tx, like).build()));
    if (result.status === "SUCCESS") throw new Error(`The contract accepted something it should have refused: ${hash}`);
    return { hash, refusal: refusalInEvents(result.diagnosticEventsXdr ?? []) };
  }

  async #submit(tx: Transaction): Promise<{ hash: string; result: rpc.Api.GetSuccessfulTransactionResponse | rpc.Api.GetFailedTransactionResponse }> {
    for (let attempt = 0; ; attempt++) {
      const sent = await patiently(() => this.server.sendTransaction(tx));
      if (sent.status === "ERROR") throw new Error(`The network rejected transaction ${sent.hash}`);
      if (sent.status !== "TRY_AGAIN_LATER") break;
      if (attempt === 5) throw new Error("The test network is busy. Try again in a minute.");
      await sleep(2000);
    }
    const hash = toHex(tx.hash());
    for (let i = 0; i < 60; i++) {
      const result = await patiently(() => this.server.getTransaction(hash));
      if (result.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return { hash, result };
      await sleep(1000);
    }
    throw new Error(`Transaction ${hash} is still pending`);
  }

  async latestLedger(): Promise<number> {
    return (await patiently(() => this.server.getLatestLedger())).sequence;
  }

  /** Gives a new test account 10,000 free test XLM. Fine if it already has some. */
  async fund(account: string): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${this.network.friendbot}/?addr=${account}`);
      if (res.ok || (res.status === 400 && (await res.text()).includes("already"))) break;
      if (attempt === 3) throw new Error("The test network's faucet is busy. Try again in a minute.");
      await sleep(1500 * 2 ** attempt);
    }
    // The server we send through can be a ledger or two behind the faucet, and wouldn't know the account yet.
    for (let wait = 0; ; wait++) {
      try {
        await patiently(() => this.server.getAccount(account));
        return;
      } catch (e) {
        if (wait === 15) throw e;
        await sleep(1000);
      }
    }
  }
}

export class VoicesClient extends ContractClient {
  // Calls. Build one, then `send` it.

  open(asset: Asset, range: Range, root: Uint8Array): Call {
    const code = bytes(new TextEncoder().encode(asset.code));
    return this.contract.call("open", code, address(asset.issuer), u32(range.from), u32(range.to), bytes(root));
  }

  /**
   * Names the buyer's signature explicitly, so the call can also be sent without simulating it first.
   */
  join(entry: Uint8Array, buyer: Buyer, path: Uint8Array[], commitment: bigint): Call {
    const invocation = () =>
      new xdr.InvokeContractArgs({
        contractAddress: new Address(this.contractId).toScAddress(),
        functionName: "join",
        args: [
          bytes(entry),
          address(buyer.account),
          i128(buyer.paid),
          i128(buyer.back),
          xdr.ScVal.scvVec(path.map(bytes)),
          u256(commitment),
        ],
      });
    return Operation.invokeHostFunction({
      func: xdr.HostFunction.hostFunctionTypeInvokeContract(invocation()),
      auth: [
        new xdr.SorobanAuthorizationEntry({
          credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
          rootInvocation: new xdr.SorobanAuthorizedInvocation({
            function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invocation()),
            subInvocations: [],
          }),
        }),
      ],
    });
  }

  post(entry: Uint8Array, underTen: boolean, statement: Statement, p: MemberProof): Call {
    return this.contract.call("post", bytes(entry), bool(underTen), u32(statement), u256(p.root), bytes(p.nullifier), proofValue(p));
  }

  // Reads. Free, no account needed.

  /** Null if nobody has published this entry. */
  async summary(entry: Uint8Array): Promise<Summary | null> {
    let raw;
    try {
      raw = await this.read("summary", bytes(entry));
    } catch (e) {
      if (e instanceof Refusal && e.code === 1) return null;
      throw e;
    }
    const group = (g: { members: number; voices: [number, number, number] }) => ({ members: g.members, voices: g.voices });
    return {
      asset: { code: new TextDecoder().decode(raw.entry.code), issuer: raw.entry.issuer },
      range: { from: raw.entry.from_ledger, to: raw.entry.to_ledger },
      buyerRoot: toHex(raw.entry.buyer_root),
      underTen: group(raw.under_ten),
      tenOrMore: group(raw.ten_or_more),
    };
  }

  /** A group's identity commitments in joining order. */
  async members(entry: Uint8Array, underTen: boolean): Promise<bigint[]> {
    const out: bigint[] = [];
    for (;;) {
      const page: bigint[] = await this.read("members", bytes(entry), bool(underTen), u32(out.length), u32(MEMBERS_PER_READ));
      out.push(...page);
      if (page.length < MEMBERS_PER_READ) return out;
    }
  }
}

function refusalInEvents(events: xdr.DiagnosticEvent[]): Refusal | null {
  for (const e of events) {
    if (e.event.body.type !== "v0") continue;
    for (const v of e.event.body.v0.topics) {
      if (v.type !== "scvError" || v.error.type !== "sceContract") continue;
      const code = v.error.contractCode;
      if (code in REFUSALS) return new Refusal(code as RefusalCode);
    }
  }
  return null;
}
