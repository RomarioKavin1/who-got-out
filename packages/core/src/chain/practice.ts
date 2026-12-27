// A whole coin's life on testnet, so anyone can try the real thing without owning anything.
//
// Every step is a real testnet transaction: a coin is issued, several accounts buy it on
// Stellar's exchange, one of them resells, and the figures come from Horizon through the same code that
// measures mainnet coins. All keys are made on the spot and thrown away.
import { Asset as SdkAsset, Keypair, Operation } from "@stellar/stellar-sdk";
import type { Asset } from "../asset.ts";
import { type BuyerTree, buildBuyerTree, type Range } from "../buyer-tree.ts";
import { type Buyer, type Figures, isUnderTen, tally } from "../figures.ts";
import { fetchTrades } from "../horizon.ts";
import type { Statement } from "../statements.ts";
import { keypairSigner, type Refusal, type Sent, type Simulation, type VoicesClient } from "./client.ts";
import { Identity, type ProvingFiles, proveVoice, type MemberProof } from "./proof.ts";

/** XLM each buyer pays. The last one resells at half price, mostly to the one before. */
const SPEND = ["120", "300", "80", "60", "250", "45", "100", "200"];
/** A Stellar transaction takes 20 signatures, so a bigger crowd buys in groups, each with its own reseller. */
const GROUP = 10;

export interface PracticeOptions {
  /** XLM each buyer pays. */
  spend?: readonly string[];
  code?: string;
}

export interface PracticeBuyer extends Buyer {
  key: Keypair;
  identity: Identity;
  underTen: boolean;
}

export type Report = (step: { text: string; hash?: string }) => void;

export type Cheat = "stranger" | "lie" | "altered" | "twice";
export const CHEATS: Record<Cheat, string> = {
  stranger: "Join without having bought",
  lie: "Lie about how much came back",
  altered: "Change what a buyer said",
  twice: "Speak twice",
};

export class PracticeCoin {
  readonly asset: Asset;
  readonly figures: Figures;
  readonly range: Range;
  readonly tree: BuyerTree;
  readonly buyers: PracticeBuyer[];
  /** The seller could be anyone, but the issuer can freeze the coin. */
  readonly issuer: Keypair;
  readonly #client: VoicesClient;
  readonly #outsider: Keypair;
  readonly #files?: ProvingFiles;
  #joined?: Simulation;
  #posted?: Simulation;
  #spoken = new Map<string, Statement>();

  private constructor(client: VoicesClient, asset: Asset, figures: Figures, range: Range, keys: Keypair[], issuer: Keypair, outsider: Keypair, files?: ProvingFiles) {
    this.#client = client;
    this.issuer = issuer;
    this.#outsider = outsider;
    this.#files = files;
    this.asset = asset;
    this.figures = figures;
    this.range = range;
    this.tree = buildBuyerTree(asset, range, figures.buyers);
    this.buyers = keys.map((key) => {
      const b = figures.buyers.find((x) => x.account === key.publicKey())!;
      return { ...b, key, identity: new Identity(), underTen: isUnderTen(b) };
    });
  }

  /** Issues a coin, sells it to a buyer for each amount in `spend`, and reads the result back from public data. */
  static async create(client: VoicesClient, report: Report, files?: ProvingFiles, { spend = SPEND, code = "PRACTICE" }: PracticeOptions = {}): Promise<PracticeCoin> {
    // Never funded by, or paid from, the buyers: this is the account that carries the anonymous post.
    const outsider = Keypair.random();
    const [issuer, seller] = [Keypair.random(), Keypair.random()];
    const buyers = spend.map((amount) => ({ key: Keypair.random(), amount }));
    await Promise.all([client.fund(issuer.publicKey()), client.fund(outsider.publicKey())]);

    const coin = new SdkAsset(code, issuer.publicKey());
    const xlm = SdkAsset.native();
    const from = await client.latestLedger();
    const open = (k: Keypair, balance: number) => [
      Operation.createAccount({ destination: k.publicKey(), startingBalance: `${balance}` }),
      Operation.changeTrust({ asset: coin, source: k.publicKey() }),
    ];
    const issued = await client.sendClassic(
      [
        ...open(seller, 50),
        Operation.payment({ asset: coin, amount: "1000000", destination: seller.publicKey() }),
        Operation.manageSellOffer({ selling: coin, buying: xlm, amount: "1000000", price: "1", source: seller.publicKey() }),
      ],
      [issuer, seller],
    );
    report({ text: `Issued a test coin, ${code}, with one seller`, hash: issued.hash });

    const buy = ({ key, amount }: (typeof buyers)[number]) => {
      const account = key.publicKey();
      return Operation.pathPaymentStrictSend({ sendAsset: xlm, sendAmount: amount, destAsset: coin, destMin: "1", destination: account, source: account });
    };
    let to = 0;
    for (let start = 0; start < buyers.length; start += GROUP) {
      const group = buyers.slice(start, start + GROUP);
      const [hunter, reseller] = group.slice(-2) as [(typeof buyers)[number], (typeof buyers)[number]];
      const bought = await client.sendClassic(
        [
          ...group.flatMap((b) => open(b.key, Number(b.amount) + 10)),
          ...group.filter((b) => b !== hunter).map(buy),
          Operation.manageSellOffer({ selling: coin, buying: xlm, amount: reseller.amount, price: "0.5", source: reseller.key.publicKey() }),
          buy(hunter),
        ],
        [issuer, ...group.map((b) => b.key)],
      );
      report({ text: `${group.length} buyers paid for it, and one resold at half price`, hash: bought.hash });
      to = bought.ledger + 1;
    }

    const asset = { code, issuer: issuer.publicKey() };
    const range = { from, to };
    for (let i = 0; ; i++) {
      const { trades } = await fetchTrades(asset, { horizon: client.network.horizon, range });
      if (new Set(trades.map((t) => t.buyer)).size >= spend.length) {
        report({ text: `Read ${trades.length} trades back from Stellar's public data` });
        return new PracticeCoin(client, asset, tally(trades), range, buyers.map((b) => b.key), issuer, outsider, files);
      }
      if (i === 20) throw new Error("The test network's public data is running late. Try again in a minute.");
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  /** Publishes the buyer tree, then every buyer joins with their own signature. */
  async publishAndJoin(report: Report): Promise<void> {
    const opened = await this.#client.send(this.#client.open(this.asset, this.range, this.tree.root), keypairSigner(this.#outsider));
    report({ text: `Published the list of ${this.tree.size} buyers`, hash: opened.hash });
    for (const [i, b] of this.buyers.entries()) {
      const call = this.#client.join(this.tree.id, b, this.tree.path(b.account)!, b.identity.commitment);
      const sent = await this.#client.send(call, keypairSigner(b.key));
      this.#joined ??= sent.simulation;
      report({ text: `Buyer ${i + 1} joined the “${b.underTen ? "under 10%" : "10% or more"} back” group`, hash: sent.hash });
    }
  }

  #prove(b: PracticeBuyer, statement: Statement): Promise<MemberProof> {
    return this.#client
      .members(this.tree.id, b.underTen)
      .then((members) => proveVoice(b.identity, members, { entry: this.tree.id, underTen: b.underTen, statement }, this.#files));
  }

  /** One buyer speaks. The transaction comes from an account that has nothing to do with them. */
  async speak(buyer: number, statement: Statement): Promise<Sent & { from: string; provingMs: number }> {
    const b = this.buyers[buyer]!;
    const start = performance.now();
    const proof = await this.#prove(b, statement);
    const provingMs = Math.round(performance.now() - start);
    const sent = await this.#client.send(this.#client.post(this.tree.id, b.underTen, statement, proof), keypairSigner(this.#outsider));
    this.#posted ??= sent.simulation;
    this.#spoken.set(b.account, statement);
    return { ...sent, from: this.#outsider.publicKey(), provingMs };
  }

  /** Tries to break a rule for real. The refusal is on the ledger, with the contract's reason. */
  async cheat(kind: Cheat): Promise<{ hash: string; refusal: Refusal | null }> {
    const c = this.#client;
    const id = this.tree.id;
    if (kind === "stranger" || kind === "lie") {
      if (!this.#joined) throw new Error("Publish the buyer list first");
      const victim = this.buyers[0]!;
      const signer = kind === "stranger" ? this.#outsider : victim.key;
      // A stranger borrows a real buyer's line; a liar changes their own.
      const line = kind === "stranger" ? { ...victim, account: signer.publicKey() } : { ...victim, back: victim.paid };
      const call = c.join(id, line, this.tree.path(victim.account)!, new Identity().commitment);
      return c.sendExpectingRefusal(call, keypairSigner(signer), this.#joined);
    }
    const speaker = this.buyers.find((b) => this.#spoken.has(b.account));
    if (!this.#posted || !speaker) throw new Error("Let a buyer speak first");
    if (kind === "twice") {
      const statement = this.#spoken.get(speaker.account) === 1 ? 2 : 1;
      const again = c.post(id, speaker.underTen, statement, await this.#prove(speaker, statement));
      return c.sendExpectingRefusal(again, keypairSigner(this.#outsider), this.#posted);
    }
    // Someone who hasn't spoken proves "I had no problem"; the cheat submits it as "I couldn't sell".
    const quiet = this.buyers.find((b) => b.underTen && !this.#spoken.has(b.account));
    if (!quiet) throw new Error("Every buyer has already spoken");
    const proof = await this.#prove(quiet, 2);
    const honest = await c.simulate(c.post(id, true, 2, proof));
    return c.sendExpectingRefusal(c.post(id, true, 1, proof), keypairSigner(this.#outsider), honest);
  }
}
