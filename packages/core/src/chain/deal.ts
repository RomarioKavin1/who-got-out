// "Would you buy it back?" on testnet, with every account played by whoever runs this. The coin is a
// real testnet coin with a few buyers of its own, so a backer can prove they're one of them.
import { Asset as SdkAsset, AuthRevocableFlag, Contract, Keypair, Operation } from "@stellar/stellar-sdk";
import { type Asset, toStroops } from "../asset.ts";
import { buildBuyerTree, fromHex, type Range, toHex } from "../buyer-tree.ts";
import { isUnderTen, tally } from "../figures.ts";
import { fetchTrades } from "../horizon.ts";
import type { BuybackClient, Terms } from "./buyback.ts";
import { address, bool, keypairSigner, type Sent, type VoicesClient } from "./client.ts";
import { PracticeCoin, type Report } from "./practice.ts";
import { Identity, provePromise, type ProvingFiles } from "./proof.ts";

/** Three who got back nothing or nearly nothing, so a backer has a small crowd to hide in, and a reseller. */
const EARLIER_BUYERS = ["120", "80", "200", "60"];
const HOUR = 3600;
const TIMES: Pick<Terms, "answerTime" | "buyTime" | "sellTime"> = { answerTime: 24 * HOUR, buyTime: HOUR, sellTime: 24 * HOUR };

export interface Clients {
  voices: VoicesClient;
  buyback: BuybackClient;
  files?: ProvingFiles;
}

/** The account that locked the money, or is about to. The refund goes to it, so keep it. */
export interface BackerKey {
  account: string;
  secret: string;
}

const newBacker = (): BackerKey => {
  const key = Keypair.random();
  return { account: key.publicKey(), secret: key.secret() };
};

/** Everything needed to carry on after closing the page. Test accounts only, holding free test XLM. */
export interface SavedDeal {
  id: number;
  code: string;
  /** What the buyer would spend, in XLM. The coin sells for 1 XLM, so also how many they'd get. */
  spend: string;
  issuer: string;
  buyer: string;
  /** Set if the question was answered from here. */
  backer?: BackerKey;
  bought?: boolean;
  frozen?: boolean;
  /** The coin's earlier buyers, until they've all joined its list. */
  joining?: { range: Range; buyers: { secret: string; identity: string }[] };
  /** Once the earlier buyers have joined: what a backer needs to prove they're one of them. */
  list?: { entry: string; root: string; range: Range; identity: string };
}

/** Sends a promise from a new account. `keep` gets its key first, in case the reply never arrives. */
export async function promiseFromNewAccount(client: BuybackClient, id: number, keep: (key: BackerKey) => void): Promise<Sent> {
  const key = newBacker();
  keep(key);
  await client.fund(key.account);
  return client.send(client.promise(id, key.account), keypairSigner(Keypair.fromSecret(key.secret)));
}

/**
 * Whether a buyer list in the Voices contract is what the coin's public trades say, for all of them up to
 * `until`. Anyone can publish a list, so a proof means nothing until someone has checked this. A list that
 * stops early could hide that its buyer sold at a profit afterwards.
 */
export async function isRealBuyerList(voices: VoicesClient, coin: Asset, entry: string, until: Date): Promise<boolean> {
  const listed = await voices.summary(fromHex(entry));
  if (!listed || listed.asset.code !== coin.code || listed.asset.issuer !== coin.issuer) return false;
  const { range } = listed;
  const { trades, complete } = await fetchTrades(coin, { horizon: voices.network.horizon, maxPages: 25 });
  if (!complete) throw new Error("The coin has too many trades to check here.");
  const inside = trades.filter((t) => t.ledger >= range.from && t.ledger < range.to);
  if (trades.some((t) => !inside.includes(t) && new Date(t.time) < until)) return false;
  const { buyers } = tally(inside);
  return buyers.length > 0 && toHex(buildBuyerTree(coin, range, buyers).id) === entry;
}

/** After a sale, sends the coins to the backer who paid for them. */
export async function collectCoins(client: BuybackClient, id: number, backerSecret: string): Promise<Sent> {
  const ask = (await client.get(id))!;
  const key = Keypair.fromSecret(backerSecret);
  await client.sendClassic([Operation.changeTrust({ asset: new SdkAsset(ask.asset.code, ask.asset.issuer) })], [key]);
  return client.send(client.move("collect", id), keypairSigner(key));
}

export class PracticeDeal {
  readonly #c: Clients;
  readonly saved: SavedDeal;
  /** Called whenever `saved` changes, so it can be stored. */
  onChange: () => void = () => {};

  constructor(clients: Clients, saved: SavedDeal) {
    this.#c = clients;
    this.saved = saved;
  }

  #save(changes: Partial<SavedDeal>) {
    Object.assign(this.saved, changes);
    this.onChange();
  }

  /**
   * Issues a coin and asks the question. `joined` finishes later, when the coin's earlier buyers are
   * ready to prove they bought it. Nobody has to wait for that to send the question.
   */
  static async ask(c: Clients, q: { code: string; spend: string; price: string }, report: Report): Promise<{ deal: PracticeDeal; joined: Promise<void> }> {
    const buyer = Keypair.random();
    const [coin] = await Promise.all([PracticeCoin.create(c.voices, report, c.files, { spend: EARLIER_BUYERS, code: q.code }), c.voices.fund(buyer.publicKey())]);
    const terms: Terms = { asset: coin.asset, coins: toStroops(q.spend), price: toStroops(q.price), ...TIMES };
    const id = crypto.getRandomValues(new Uint32Array(1))[0]! || 1;
    const asked = await c.buyback.send(c.buyback.ask(id, buyer.publicKey(), terms), keypairSigner(buyer));
    report({ text: "Asked the question", hash: asked.hash });
    const deal = new PracticeDeal(c, { id, code: q.code, spend: q.spend, issuer: coin.issuer.secret(), buyer: buyer.secret() });
    deal.#save({ joining: { range: coin.range, buyers: coin.buyers.map((b) => ({ secret: b.key.secret(), identity: b.identity.export() })) } });
    return { deal, joined: deal.finishJoining(report) };
  }

  /** Publishes the coin's buyer list and joins whoever hasn't yet, so it can carry on after the page was closed. */
  async finishJoining(report: Report): Promise<void> {
    const { joining, code } = this.saved;
    if (!joining) return;
    const { voices } = this.#c;
    const coin = { code, issuer: this.#coin.getIssuer()! };
    const { trades } = await fetchTrades(coin, { horizon: voices.network.horizon, range: joining.range });
    const lines = tally(trades).buyers;
    const tree = buildBuyerTree(coin, joining.range, lines);
    const buyers = joining.buyers.map((b) => {
      const key = Keypair.fromSecret(b.secret);
      const line = lines.find((x) => x.account === key.publicKey())!;
      return { key, line, underTen: isUnderTen(line), identity: Identity.import(b.identity) };
    });
    if (!(await voices.summary(tree.id))) {
      const { hash } = await voices.send(voices.open(coin, joining.range, tree.root), keypairSigner(buyers[0]!.key));
      report({ text: `Published the list of ${tree.size} buyers`, hash });
    }
    const joined = new Set((await Promise.all([true, false].map((underTen) => voices.members(tree.id, underTen)))).flat());
    for (const [i, b] of buyers.entries()) {
      if (joined.has(b.identity.commitment)) continue;
      const { hash } = await voices.send(voices.join(tree.id, b.line, tree.path(b.line.account)!, b.identity.commitment), keypairSigner(b.key));
      report({ text: `Buyer ${i + 1} joined the “${b.underTen ? "under 10%" : "10% or more"} back” group`, hash });
    }
    const possible = buyers.filter((b) => b.underTen);
    // Chosen at random, or anyone who read this would know which buyer it is.
    const backer = possible[crypto.getRandomValues(new Uint32Array(1))[0]! % possible.length]!;
    this.#save({ joining: undefined, list: { entry: toHex(tree.id), root: toHex(tree.root), range: joining.range, identity: backer.identity.export() } });
  }

  get #coin() {
    return new SdkAsset(this.saved.code, Keypair.fromSecret(this.saved.issuer).publicKey());
  }

  #asBuyer(step: "hand_over" | "sell" | "take_back" | "collect" | "end"): Promise<Sent> {
    return this.#c.buyback.send(this.#c.buyback.move(step, this.saved.id), keypairSigner(Keypair.fromSecret(this.saved.buyer)));
  }

  /** The backer accepts. With `proven`, they show they're one of the coin's earlier buyers, but not which. */
  async promise(proven: boolean): Promise<Sent> {
    const { voices, buyback, files } = this.#c;
    const { id, list } = this.saved;
    if (!proven) return promiseFromNewAccount(buyback, id, (backer) => this.#save({ backer }));
    if (!list) throw new Error("The coin's earlier buyers haven't joined yet.");
    // A new account pays, so nothing on the ledger points to the buyer behind it.
    const backer = newBacker();
    this.#save({ backer });
    const entry = fromHex(list.entry);
    const [members] = await Promise.all([voices.members(entry, true), buyback.fund(backer.account)]);
    const terms = { contract: buyback.contractId, ask: id, backer: backer.account, entry };
    const proof = await provePromise(Identity.import(list.identity), members, terms, files);
    const call = buyback.promise(id, backer.account, { range: list.range, buyerRoot: fromHex(list.root), underTen: true, proof });
    return buyback.send(call, keypairSigner(Keypair.fromSecret(backer.secret)));
  }

  /** The buyer spends their XLM on Stellar's own exchange, like anyone would. */
  async buy(): Promise<{ hash: string }> {
    const key = Keypair.fromSecret(this.saved.buyer);
    const [coin, amount] = [this.#coin, this.saved.spend];
    const { hash } = await this.#c.buyback.sendClassic(
      [
        Operation.changeTrust({ asset: coin }),
        Operation.pathPaymentStrictReceive({ sendAsset: SdkAsset.native(), sendMax: amount, destAsset: coin, destAmount: amount, destination: key.publicKey() }),
      ],
      [key],
    );
    this.#save({ bought: true });
    return { hash };
  }

  /** The issuer freezes the buyer's coins, wherever they are now. */
  async freeze(): Promise<{ hash: string }> {
    const { buyback } = this.#c;
    const key = Keypair.fromSecret(this.saved.issuer);
    const ask = (await buyback.get(this.saved.id))!;
    await buyback.sendClassic([Operation.setOptions({ setFlags: AuthRevocableFlag })], [key]);
    const holder = ask.delivered ? buyback.contractId : ask.buyer;
    const sent = await buyback.send(new Contract(ask.coin).call("set_authorized", address(holder), bool(false)), keypairSigner(key));
    this.#save({ frozen: true });
    return sent;
  }

  handOver = () => this.#asBuyer("hand_over");
  sell = () => this.#asBuyer("sell");
  takeBack = () => this.#asBuyer("take_back");
  /** Brings the coins back to the buyer once the deal is off. */
  collectAsBuyer = () => this.#asBuyer("collect");
  collectAsBacker = () => collectCoins(this.#c.buyback, this.saved.id, this.saved.backer!.secret);

  /** Asks for the backer's money back. Anyone may, but it's refused while the buyer has time. */
  end(): Promise<Sent> {
    return this.#asBuyer("end");
  }
}
