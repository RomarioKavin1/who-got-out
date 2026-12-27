import { buildBuyerTree, type Buyer, fetchTrades, formatXlm, fromHex, isUnderTen, MIN_PAID, type Snapshot, type Statement, tally } from "@who-got-out/core";
import { messageOf, Problem } from "@who-got-out/ui";
import { loadChain } from "../chain.ts";
import { useState } from "react";
import { CONTRACT, PROVING_FILES, testnetTx } from "../data.ts";
import { fromBackup, readIdentity, saveIdentity, type StoredIdentity, toBackup } from "../identity.ts";
import { connectWallet, walletSigner } from "../wallet.ts";
import { StatementPicker } from "./Statement.tsx";

type Step =
  | { at: "start" }
  | { at: "no-wallet" }
  | { at: "not-a-buyer"; account: string }
  | { at: "too-small"; buyer: Buyer }
  | { at: "can-join"; buyer: Buyer; path: Uint8Array[]; possible: number }
  | { at: "joined"; id: StoredIdentity; members: number }
  | { at: "spoken"; hash?: string };

/** Below this, a voice could be guessed from who joined. */
const ENOUGH_TO_HIDE = 10;

/** Lets someone who really bought this coin join with their wallet, then speak without it. */
export function Speak({ snapshot: s, onSpoken }: { snapshot: Snapshot; onSpoken: () => void }) {
  const stored = readIdentity(s.entry);
  const [step, setStep] = useState<Step>(stored?.spoken ? { at: "spoken" } : { at: "start" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statement, setStatement] = useState<Statement>(1);
  /** They know they could be recognised, and want to speak anyway. */
  const [exposed, setExposed] = useState(false);
  const entry = fromHex(s.entry);

  const run = (label: string, work: () => Promise<Step>) => async () => {
    setBusy(label);
    setError(null);
    try {
      setStep(await work());
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  /** Asks the contract, not this browser: a join may have been cancelled, or finished after the page closed. */
  const joinedStep = async (id: StoredIdentity): Promise<Step | null> => {
    const { Identity, VoicesClient } = await loadChain();
    const members = await new VoicesClient(CONTRACT).members(entry, id.underTen);
    if (!members.includes(Identity.import(id.secret).commitment)) return null;
    const joined = { ...id, joined: true };
    saveIdentity(s.entry, joined);
    return { at: "joined", id: joined, members: members.length };
  };

  const start = run("Looking for your purchases…", async () => {
    const joined = stored && (await joinedStep(stored));
    if (joined) return joined;
    const account = await connectWallet();
    if (!account) return { at: "no-wallet" };
    const { trades } = await fetchTrades(s, { range: s.range });
    const { buyers } = tally(trades);
    const buyer = buyers.find((b) => b.account === account);
    if (!buyer) return { at: "not-a-buyer", account };
    if (buyer.paid < MIN_PAID) return { at: "too-small", buyer };
    const possible = buyers.filter((b) => b.paid >= MIN_PAID && isUnderTen(b) === isUnderTen(buyer)).length;
    return { at: "can-join", buyer, path: buildBuyerTree(s, s.range, buyers).path(account)!, possible };
  });

  const join = (buyer: Buyer, path: Uint8Array[]) =>
    run("Waiting for your wallet…", async () => {
      const { Identity, Refusal, VoicesClient } = await loadChain();
      const client = new VoicesClient(CONTRACT);
      await client.fund(buyer.account); // the same account needs free test XLM on the test network
      // Reuse an identity whose join never went through.
      const kept = readIdentity(s.entry);
      const identity = kept ? Identity.import(kept.secret) : new Identity();
      const id = { secret: identity.export(), underTen: isUnderTen(buyer) };
      // Saved first: if this page closes while the transaction is on its way, the voice isn't lost.
      if (!saveIdentity(s.entry, id)) {
        throw new Error("This browser is set to block saved data, so it would forget your key and you couldn't speak. Allow it for this website, then try again.");
      }
      try {
        await client.send(client.join(entry, buyer, path, identity.commitment), await walletSigner(buyer.account, client.network.passphrase));
      } catch (e) {
        if (e instanceof Refusal && e.reason === "AlreadyJoined") {
          throw new Error("This account has already joined from another browser. To speak here, use the speaking key you kept from there.");
        }
        throw e;
      }
      return (await joinedStep(id)) ?? { at: "joined", id, members: 1 };
    });

  const restore = (text: string) =>
    run("Checking your key…", async () => {
      const id = fromBackup(text);
      if (!id) throw new Error("That isn't a key from this website. It starts with “under10:” or “10plus:”.");
      const joined = await joinedStep(id);
      if (!joined) throw new Error(`That key hasn't joined ${s.code}'s buyers. Keys work for one coin each.`);
      return joined;
    })();

  const speak = (id: StoredIdentity) =>
    run("Making your proof…", async () => {
      const { Identity, Refusal, VoicesClient, keypairSigner, proveVoice } = await loadChain();
      const { Keypair } = await import("@stellar/stellar-sdk");
      const client = new VoicesClient(CONTRACT);
      const members = await client.members(entry, id.underTen);
      const proof = await proveVoice(Identity.import(id.secret), members, { entry, underTen: id.underTen, statement }, PROVING_FILES);
      setBusy("Sending it from a new account…");
      // A brand-new account pays, so the transaction itself doesn't name the buyer.
      const courier = Keypair.random();
      await client.fund(courier.publicKey());
      let hash: string | undefined;
      try {
        ({ hash } = await client.send(client.post(entry, id.underTen, statement, proof), keypairSigner(courier)));
      } catch (e) {
        // An earlier try went through, though this browser never heard back.
        if (!(e instanceof Refusal && e.reason === "AlreadyPosted")) throw e;
      }
      saveIdentity(s.entry, { ...id, spoken: true });
      onSpoken();
      return { at: "spoken", hash };
    });

  return (
    <section className="stack card coin-speak">
      <h3>Did you buy {s.code}?</h3>
      {step.at === "start" && (
        <>
          <p>
            {stored?.joined
              ? "This browser remembers you for this coin. Carry on where you left off."
              : "You can say what happened. Everyone will see it came from a real buyer, and the public ledger won’t show which one. How well that hides you depends on how many others join before you speak."}
          </p>
          {!stored?.joined && (
            <p className="small">You'll be asked to sign one transaction on Stellar's test network. It's free, and it can't touch your real XLM or coins.</p>
          )}
          <button type="button" className="button primary" onClick={start} disabled={!!busy}>
            {busy ?? (stored?.joined ? "Continue" : "Connect my wallet")}
          </button>
          {!stored?.joined && <Restore onRestore={restore} disabled={!!busy} />}
        </>
      )}
      {step.at === "no-wallet" && (
        <>
          <p>
            This needs <a href="https://varialwallet.com">Varial</a> (formerly Freighter), holding the account you bought with. Reload this page after installing it.
          </p>
          <p>
            No wallet? You can <a href="/try">try the whole thing with a test coin</a>.
          </p>
        </>
      )}
      {step.at === "not-a-buyer" && (
        <>
          <p>
            <code>{step.account}</code> didn't buy {s.code} with XLM in the period we counted.
          </p>
          <button type="button" className="button" onClick={start} disabled={!!busy}>
            {busy ?? "Try another account"}
          </button>
        </>
      )}
      {step.at === "too-small" && (
        <p>
          You paid {formatXlm(step.buyer.paid)} XLM. Only buyers who paid at least {formatXlm(MIN_PAID)} XLM can speak, to keep out throwaway accounts.
        </p>
      )}
      {step.at === "can-join" && (
        <>
          <p>
            You paid {formatXlm(step.buyer.paid)} XLM and got {formatXlm(step.buyer.back)} XLM back. You'll join the group that got back{" "}
            {isUnderTen(step.buyer) ? "under 10%" : "10% or more"}.
          </p>
          {step.possible < ENOUGH_TO_HIDE && (
            <p className="notice">
              {step.possible === 1 ? `You’re the only ${s.code} buyer who can be in that group. If you speak, everyone will know it was you.` : `Only ${step.possible} of ${s.code}’s buyers can ever be in that group. If you speak, people could guess it was you.`}
            </p>
          )}
          <p>Joining is public: anyone can see that this account joined. What you say later won't name you, but a small group, or speaking soon after joining, can still give you away. It costs nothing, on Stellar's test network.</p>
          <button type="button" className="button primary" onClick={join(step.buyer, step.path)} disabled={!!busy}>
            {busy ?? "Join with my wallet"}
          </button>
          <Restore onRestore={restore} disabled={!!busy} />
        </>
      )}
      {step.at === "joined" && (
        <>
          <p>
            {step.members === 1 ? "You're the only one in your group so far. If you speak now, everyone will know it was you." : `${step.members} buyers are in your group, including you.`}{" "}
            {step.members > 1 && step.members < ENOUGH_TO_HIDE && "If you speak now, people could guess it was you."}
          </p>
          <p className="small">
            Only buyers who joined before you speak hide you. Anyone who joins later doesn't, and accounts the seller controls don't hide you from the seller.
            {step.members < ENOUGH_TO_HIDE && ` You'd be harder to pick out once ${ENOUGH_TO_HIDE} have joined. This browser will remember you.`}
          </p>
          <StatementPicker value={statement} onChange={setStatement} disabled={!!busy} />
          {step.members < ENOUGH_TO_HIDE && (
            <label className="agree">
              <input type="checkbox" checked={exposed} onChange={(e) => setExposed(e.target.checked)} disabled={!!busy} />
              Speak anyway. I don’t mind if people work out it was me.
            </label>
          )}
          <button type="button" className="button primary" onClick={speak(step.id)} disabled={!!busy || (step.members < ENOUGH_TO_HIDE && !exposed)}>
            {busy ?? "Speak"}
          </button>
          <details>
            <summary>Keep a copy of your speaking key</summary>
            <div className="stack">
              <p>
                It's the only way to speak from another browser, or after clearing this one. Anyone who has it can speak in your place, and can tell that it was you. It has nothing to do with your wallet's secret key.
              </p>
              <code>{toBackup(step.id)}</code>
            </div>
          </details>
        </>
      )}
      {step.at === "spoken" && (
        <p>
          You've spoken. {step.hash && <a href={testnetTx(step.hash)}>See the transaction</a>} {step.hash && "It doesn't name you."}
        </p>
      )}
      <div role="status" className="sr-only">
        {busy}
      </div>
      {error && <Problem message={error} />}
    </section>
  );
}

function Restore({ onRestore, disabled }: { onRestore: (text: string) => void; disabled: boolean }) {
  const [text, setText] = useState("");
  return (
    <details>
      <summary>I joined in another browser</summary>
      <form
        className="stack wide"
        onSubmit={(e) => {
          e.preventDefault();
          onRestore(text);
        }}
      >
        <label htmlFor="speaking-key">Your speaking key</label>
        <p className="small">It starts with “under10:” or “10plus:”. Never enter your wallet's secret key or recovery phrase here, or on any website.</p>
        <div className="composer wide">
          <input id="speaking-key" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} />
          <button type="submit" className="button" disabled={disabled}>
            Use it
          </button>
        </div>
      </form>
    </details>
  );
}
