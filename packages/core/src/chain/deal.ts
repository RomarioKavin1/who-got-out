// "Would you buy it back?" on testnet, with every account played by whoever runs this. The coin is a
// real testnet coin with a few buyers of its own, so a backer can prove they're one of them.
import { Asset as SdkAsset, AuthRevocableFlag, Contract, Keypair, Operation } from "@stellar/stellar-sdk";
import { toStroops } from "../asset.ts";
import { fromHex, type Range, toHex } from "../buyer-tree.ts";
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

/** Everything needed to carry on after closing the page. Test accounts only, holding free test XLM. */
export interface SavedDeal {
  id: number;
  code: string;
  /** What the buyer would spend, in XLM. The coin sells for 1 XLM, so also how many they'd get. */
  spend: string;
  issuer: string;
  buyer: string;
  backer?: string;
  bought?: boolean;
  frozen?: boolean;
  /** Once the earlier buyers have joined: what a backer needs to prove they're one of them. */
  list?: { entry: string; root: string; range: Range; identity: string };
}

/** Sends a promise from a new account, which then owns it. */
export async function promiseFromNewAccount(client: BuybackClient, id: number): Promise<{ sent: Sent; secret: string }> {
  const key = Keypair.random();
  await client.fund(key.publicKey());
  return { sent: await client.send(client.promise(id, key.publicKey()), keypairSigner(key)), secret: key.secret() };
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

  constructor(clients: Clients, saved: SavedDeal) {
    this.#c = clients;
    this.saved = saved;
  }

  /**
   * Issues a coin and asks the question. `joined` finishes later, when the coin's earlier buyers are
   * ready to prove they bought it. Nobody has to wait for that to send the question.
   */
  static async ask(c: Clients, q: { code: string; spend: string; price: string }, report: Report): Promise<{ deal: PracticeDeal; joined: Promise<void> }> {
    const buyer = Keypair.random();
    const [coin] = await Promise.all([PracticeCoin.create(c.voices, report, c.files, { spend: EARLIER_BUYERS, code: q.code }), c.voices.fund(buyer.publicKey())]);
    const terms: Terms = { asset: coin.asset, coins: toStroops(q.spend), price: toStroops(q.price), ...TIMES };
    const asked = await c.buyback.send(c.buyback.ask(buyer.publicKey(), terms), keypairSigner(buyer));
    const id = Number(asked.value?.type === "scvU32" ? asked.value.u32 : NaN);
    report({ text: `Asked question ${id}`, hash: asked.hash });
    const deal = new PracticeDeal(c, { id, code: q.code, spend: q.spend, issuer: coin.issuer.secret(), buyer: buyer.secret() });
    const joined = coin.publishAndJoin(report).then(() => {
      const backer = coin.buyers.find((b) => b.underTen)!;
      deal.saved.list = { entry: toHex(coin.tree.id), root: toHex(coin.tree.root), range: coin.range, identity: backer.identity.export() };
    });
    return { deal, joined };
  }

  get #coin() {
    return new SdkAsset(this.saved.code, Keypair.fromSecret(this.saved.issuer).publicKey());
  }

  #asBuyer(step: "hand_over" | "sell" | "take_back"): Promise<Sent> {
    return this.#c.buyback.send(this.#c.buyback.move(step, this.saved.id), keypairSigner(Keypair.fromSecret(this.saved.buyer)));
  }

  /** The backer accepts. With `proven`, they show they're one of the coin's earlier buyers, but not which. */
  async promise(proven: boolean): Promise<Sent> {
    const { voices, buyback, files } = this.#c;
    const { id, list } = this.saved;
    if (!proven) {
      const { sent, secret } = await promiseFromNewAccount(buyback, id);
      this.saved.backer = secret;
      return sent;
    }
    if (!list) throw new Error("The coin's earlier buyers haven't joined yet.");
    // A new account pays, so nothing on the ledger points to the buyer behind it.
    const key = Keypair.random();
    const entry = fromHex(list.entry);
    const [members] = await Promise.all([voices.members(entry, true), buyback.fund(key.publicKey())]);
    const terms = { contract: buyback.contractId, ask: id, backer: key.publicKey(), entry };
    const proof = await provePromise(Identity.import(list.identity), members, terms, files);
    const call = buyback.promise(id, key.publicKey(), { range: list.range, buyerRoot: fromHex(list.root), underTen: true, proof });
    const sent = await buyback.send(call, keypairSigner(key));
    this.saved.backer = key.secret();
    return sent;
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
    this.saved.bought = true;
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
    this.saved.frozen = true;
    return sent;
  }

  handOver = () => this.#asBuyer("hand_over");
  sell = () => this.#asBuyer("sell");
  takeBack = () => this.#asBuyer("take_back");
  collect = () => collectCoins(this.#c.buyback, this.saved.id, this.saved.backer!);

  /** Tries to get the backer's money out while it's still promised. Always refused. */
  leaveEarly(): Promise<Sent> {
    const { buyback } = this.#c;
    return buyback.send(buyback.move("end", this.saved.id), keypairSigner(Keypair.fromSecret(this.saved.backer!)));
  }
}
