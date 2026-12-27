import { formatXlm } from "@who-got-out/core";
import type { Ask, BackerKey, PracticeDeal } from "@who-got-out/core/chain";
import { messageOf, Problem, useLoad } from "@who-got-out/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { loadChain } from "../chain.ts";
import { clients, type LogLine, open, readDeal, resume, saveDeal } from "../deals.ts";
import { Chain } from "../sections/Chain.tsx";
import { Stage } from "../sections/Stage.tsx";

/** How often to look for the other person's answer. */
const POLL_MS = 4000;
const when = (d: Date) => d.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });

export function Deal() {
  const { id = "" } = useParams();
  const n = Number(id);
  return Number.isInteger(n) && n > 0 && n < 2 ** 32 ? (
    <section className="band band-yours">
      <DealPage key={n} id={n} />
    </section>
  ) : (
    <Missing />
  );
}

const Missing = () => (
  <div className="stack">
    <h1>Nobody has asked this</h1>
    <p>The link may be incomplete.</p>
    <Link to="/ask">Ask someone yourself</Link>
  </div>
);

type Work = () => Promise<{ hash: string }>;
/** `run(label, what happened, work)`: does one step and records it. */
type Run = (label: string, done: string, work: Work) => void;

/** One deal. `embedded` is on the front page, right after asking. */
export function DealPage({ id, embedded }: { id: number; embedded?: boolean }) {
  const Heading = embedded ? "h2" : "h1";
  const scene = useRef<HTMLDivElement>(null);
  const [ask, setAsk] = useState<Ask | null>();
  const [deal, setDeal] = useState<PracticeDeal | null>(open.get(id)?.deal ?? null);
  const [backer, setBacker] = useState(() => readDeal(id).backer);
  const [log, setLog] = useState<LogLine[]>(() => open.get(id)?.log ?? readDeal(id).log);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { buyback } = await clients();
    setAsk(await buyback.get(id));
  }, [id]);

  useEffect(() => {
    const saved = readDeal(id).deal;
    if (!deal && saved) {
      void Promise.all([loadChain(), clients()]).then(([{ PracticeDeal }, c]) => {
        const deal = new PracticeDeal(c, saved);
        deal.onChange = () => saveDeal(id, { ...readDeal(id), deal: deal.saved });
        setDeal(resume(deal));
      });
    }
    let failures = 0;
    const look = () =>
      refresh().then(
        () => void (failures = 0),
        // One lost reply is normal. Only say so if nothing has loaded, or it keeps happening.
        (e) => ++failures > 2 && setError(messageOf(e)),
      );
    void look();
    const timer = setInterval(() => document.visibilityState === "visible" && void look(), POLL_MS);
    return () => clearInterval(timer);
  }, [id]);

  const run: Run = async (label, done, work) => {
    setBusy(label);
    setError(null);
    // The money and the coins move up here, so be there to see it.
    scene.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    try {
      const { hash } = await work();
      const lines = [...(open.get(id)?.log ?? log), { text: done, hash }];
      const live = open.get(id);
      if (live) live.log.push({ text: done, hash });
      setLog(lines);
      const saved = readDeal(id);
      saveDeal(id, { ...saved, ...(deal && { deal: deal.saved }), log: lines });
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  // While the earlier buyers sign up, their transactions arrive by themselves.
  const preparing = open.get(id)?.preparing ?? false;
  useEffect(() => {
    if (!preparing) return;
    const timer = setInterval(() => setLog([...(open.get(id)?.log ?? [])]), 1000);
    return () => clearInterval(timer);
  }, [id, preparing]);

  if (ask === undefined) return error ? <Problem message={error} retry={() => location.reload()} /> : <p>Reading question {id}…</p>;
  if (ask === null) return <Missing />;

  const price = formatXlm(ask.price);
  const spend = Number(deal?.saved.spend ?? 0);
  const answer = async () => {
    const { promiseFromNewAccount } = await loadChain();
    return promiseFromNewAccount((await clients()).buyback, id, (key) => {
      saveDeal(id, { ...readDeal(id), backer: key });
      setBacker(key);
    });
  };
  const late = Date.now() > ask.deadline.getTime();
  const locked = (ask.step === "promised" || ask.step === "held") && !late;
  const step = { ask, late, price, busy, run };
  const question = `Would you buy it back from me for ${price} XLM?`;
  const shown = { step: ask.step, code: ask.asset.code, price: Number(ask.price) / 1e7, delivered: ask.delivered };
  return (
    <div className="deal">
      {!embedded && <title>{`Would you buy it back for ${price} XLM? · Who Got Out`}</title>}
      <Heading className="deal-question">{question}</Heading>
      <div ref={scene} className="deal-scene">
      <Stage {...shown} spend={spend || Number(ask.coins) / 1e7} bought={deal?.saved.bought} frozen={deal?.saved.frozen} turn={!deal || late ? undefined : ask.step === "asked" ? "them" : ask.step === "sold" || ask.step === "ended" ? undefined : "you"} />
      </div>
      {deal ? (
        <>
          <p className="deal-state" role="status">
            {ask.step === "sold"
              ? `You got ${price} of your ${spend} XLM back.`
              : locked
                ? spend > Number(ask.price) / 1e7
                  ? `${price} XLM is locked. You could still lose ${spend - Number(ask.price) / 1e7}.`
                  : `${price} XLM is locked.`
                : ask.step === "asked"
                  ? `Nobody’s money is locked. You could lose all ${spend} XLM.`
                  : `Nobody has to buy it from you now. You could lose all ${spend} XLM.`}
          </p>
          <You {...step} deal={deal} spend={spend} embedded={embedded} />
          <Them {...step} deal={deal} preparing={preparing} />
        </>
      ) : (
        <div className="deal-side">
          <p>Someone is asking you. They sent it on {when(ask.askedAt)}.</p>
          <Visitor {...step} backer={backer?.account === ask.backer ? backer : undefined} answer={answer} />
        </div>
      )}
      {error && <Problem message={error} />}
      <Chain lines={log} busy={busy ?? (preparing ? "Earlier buyers signing up…" : null)} />
    </div>
  );
}

interface StepProps {
  ask: Ask;
  /** The current step has run out of time. */
  late: boolean;
  price: string;
  busy: string | null;
  run: Run;
}

function Act({ label, doing, done, work, run, busy, primary, disabled }: { label: string; doing: string; done: string; work: Work; primary?: boolean; disabled?: boolean } & Pick<StepProps, "run" | "busy">) {
  return (
    <button type="button" className={primary ? "button primary" : "button"} disabled={!!busy || disabled} onClick={() => run(doing, done, work)}>
      {busy === doing ? doing : label}
    </button>
  );
}

/** The buyer's side. */
function You({ ask, late, price, busy, run, deal, spend, embedded }: StepProps & { deal: PracticeDeal; spend: number; embedded?: boolean }) {
  const act = { busy, run };
  const { code } = ask.asset;
  if (ask.step === "asked") {
    if (late) return <p>They never answered. You asked on {when(ask.askedAt)}, and anyone can check that on the ledger.</p>;
    return <CopyLink id={ask.id} until={when(ask.deadline)} />;
  }
  if (ask.step === "promised") {
    if (late) return <p>You didn’t hand the coins over in time, so their money goes back to them. Any coins you bought are still yours.</p>;
    return (
      <div className="deal-side">
        <h3>Your turn</h3>
        <div className="deal-next">
          {deal.saved.bought ? (
            <Act {...act} primary label="Hand the coins over" doing="Handing them over…" done="You handed the coins to the contract" work={deal.handOver} />
          ) : (
            <Act {...act} primary label={`Buy it for ${spend} XLM`} doing="Buying…" done={`You bought ${spend} ${code} for ${spend} XLM on Stellar’s exchange`} work={() => deal.buy()} />
          )}
          <p>Their promise counts once the contract has your coins. You have until {when(ask.deadline)}.</p>
        </div>
        <Provenance ask={ask} />
      </div>
    );
  }
  if (ask.step === "held") {
    return (
      <div className="deal-side">
        <h3>{late ? "Your time to sell is over" : "Your turn"}</h3>
        <div className="deal-next">
          {!late && <Act {...act} primary label={`Sell it to them for ${price} XLM`} doing="Selling…" done={`You sold to them and got ${price} XLM`} work={deal.sell} />}
          <Act {...act} label="Keep the coins instead" doing="Taking them back…" done="You called it off, and they got their money back" work={deal.takeBack} />
          <p>{late ? "The coins are yours again." : deal.saved.frozen ? "The issuer froze the coins, so nobody else can buy them from you. The promise still counts." : `You can make them pay until ${when(ask.deadline)}.`}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="deal-side">
      <p>{ask.step === "sold" ? `The ${price} XLM is in your account${deal.saved.frozen ? ", although the coins are frozen" : ""}.` : "The coins are yours, and their money went back to them."}</p>
      {ask.step === "ended" && ask.delivered && (
        <div className="deal-next">
          <p>{deal.saved.frozen ? "They’re in the contract, and stay there while the issuer has them frozen." : "They’re still in the contract."}</p>
          {!deal.saved.frozen && <Act {...act} primary label="Get your coins back" doing="Getting them back…" done="The coins are back in your account" work={deal.collectAsBuyer} />}
        </div>
      )}
      {!embedded && <Link to="/ask">Ask about another coin</Link>}
    </div>
  );
}

/** The page looks again every few seconds, but a press should show at once. */
function Again({ onClick }: { onClick: () => void }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button type="button" className="button" disabled={pressed} onClick={() => (setPressed(true), onClick())}>
      {pressed ? "One moment…" : "Try again"}
    </button>
  );
}

/** The side of whoever told you to buy, when one browser plays both. */
function Them({ ask, late, price, busy, run, deal, preparing }: StepProps & { deal: PracticeDeal; preparing: boolean }) {
  const act = { busy, run };
  const [refusal, setRefusal] = useState<string | null>(null);
  if (ask.step === "asked") {
    if (late) return <p>Their time to answer is over.</p>;
    return (
      <div className="deal-side">
        <h3>Or be them</h3>
        <div className="deal-next">
          <Act
            {...act}
            primary
            disabled={!deal.saved.list}
            label={preparing ? "Getting the proof ready…" : `Lock ${price} XLM, and prove they bought it too`}
            doing="Making the proof, then locking…"
            done={`They locked ${price} XLM and proved they bought the coin, but not which buyer they are`}
            work={() => deal.promise(true)}
          />
          {deal.saved.joining && !preparing && <Again onClick={() => resume(deal)} />}
          {!preparing && <Act {...act} label={`Just lock ${price} XLM`} doing="Locking…" done={`They locked ${price} XLM`} work={() => deal.promise(false)} />}
          {!deal.saved.list && <p role="status">{preparing ? "Four earlier buyers are signing up on-chain, so one can answer without showing which. About 40 seconds." : "The earlier buyers couldn’t finish signing up, so nobody can prove they’re one of them yet."}</p>}
        </div>
      </div>
    );
  }
  if (ask.step === "promised" || ask.step === "held") {
    if (late) return <Act {...act} primary label={`Take the ${price} XLM back`} doing="Taking it back…" done="They got their money back" work={() => deal.end()} />;
    return (
      <div className="deal-side">
        <h3>Or try to cheat as them</h3>
        <div className="deal-next">
          <button
            type="button"
            className="button"
            disabled={!!busy}
            onClick={() => {
              setRefusal("Trying…");
              deal.end().then(
                () => setRefusal("It went through, which it never should."),
                async (e) => setRefusal(e instanceof (await loadChain()).Refusal ? `Refused: ${messageOf(e)}` : messageOf(e)),
              );
            }}
          >
            Try to take it out early
          </button>
          {!deal.saved.frozen && (deal.saved.bought || ask.step === "held") && <Act {...act} label="Freeze the coins" doing="Freezing…" done="The issuer froze the coins" work={() => deal.freeze()} />}
          <p role="status">{refusal && <strong>{refusal}</strong>}</p>
        </div>
      </div>
    );
  }
  if (ask.step === "ended") return <p>They have their {price} XLM back.</p>;
  return (
    <div className="deal-side">
      <p>
        They paid {price} XLM, as promised.{" "}
        {ask.delivered && (deal.saved.frozen ? "The coins are theirs, but frozen in the contract." : "The coins are theirs now.")}
        {!ask.delivered && deal.saved.frozen && "The coins are frozen in your account, so they can’t have them."}
      </p>
      {ask.delivered && !deal.saved.frozen && deal.saved.backer?.account === ask.backer && (
        <div className="deal-next">
          <Act {...act} label="Collect the coins" doing="Collecting…" done="They collected the coins" work={deal.collectAsBacker} />
        </div>
      )}
    </div>
  );
}

/** Someone who opened the link, with no part in it yet, or who answered it from here. */
function Visitor({ ask, late, price, busy, run, backer, answer }: StepProps & { backer?: BackerKey; answer: Work }) {
  const act = { busy, run };
  const collect = async () => (await loadChain()).collectCoins((await clients()).buyback, ask.id, backer!.secret);
  const reclaim = async () => {
    const [{ keypairSigner }, { Keypair }, { buyback }] = await Promise.all([loadChain(), import("@stellar/stellar-sdk"), clients()]);
    return buyback.send(buyback.move("end", ask.id), keypairSigner(Keypair.fromSecret(backer!.secret)));
  };
  return (
    <>
      {ask.step === "asked" && late && <p className="lead">Nobody answered. The time ran out on {when(ask.deadline)}.</p>}
      {ask.step === "asked" && !late && (
        <>
          <p className="lead">You told them to buy {ask.asset.code}. Would you stand behind it?</p>
          <Terms ask={ask} price={price} />
          <Act {...act} primary label={`Lock ${price} XLM`} doing="Locking…" done={`You locked ${price} XLM`} work={answer} />
          <p>Or close this page. If nobody answers by {when(ask.deadline)}, that’s what they’ll see.</p>
        </>
      )}
      {(ask.step === "promised" || ask.step === "held") && (
        <>
          <p className="lead">
            {backer ? "Your" : "Someone’s"} {price} XLM is locked.
          </p>
          <p>
            {late
              ? "The buyer’s time is up."
              : ask.step === "promised"
                ? `The buyer has until ${when(ask.deadline)} to hand the coins over. If they don’t, the money goes back.`
                : `The buyer can take it until ${when(ask.deadline)}, and the coins go to ${backer ? "you" : "whoever locked it"}. If they don’t, it goes back.`}
          </p>
          {!backer && <Provenance ask={ask} />}
          {late && backer && <Act {...act} primary label="Get your XLM back" doing="Getting it back…" done="You got your XLM back" work={reclaim} />}
        </>
      )}
      {ask.step === "sold" && (
        <>
          <p className="lead">The buyer sold, and {backer ? "you" : "whoever locked the money"} paid {price} XLM as promised.</p>
          {backer && ask.delivered && <Act {...act} label="Collect the coins" doing="Collecting…" done="You collected the coins" work={collect} />}
        </>
      )}
      {ask.step === "ended" && <p className="lead">It’s over. The buyer kept the coins, and the {price} XLM went back.</p>}
      <p className="small">This is on Stellar’s test network. The coin is a test copy and the XLM is free test money, so nothing real can be won or lost.</p>
    </>
  );
}

const Terms = ({ ask, price }: { ask: Ask; price: string }) => (
  <p>
    Saying yes means paying {price} XLM for {formatXlm(ask.coins)} {ask.asset.code} if the buyer wants out, whatever the coins are worth by then, and even if they’re frozen. If the buyer keeps them, the money comes back.
  </p>
);

/** What's known about whoever locked the money, and what isn't. */
function Provenance({ ask: { asset, proven, askedAt } }: { ask: Ask }) {
  // The contract checked the proof, but anyone can publish a list. So check the list too.
  const [real] = useLoad(async () => {
    const [{ isRealBuyerList }, { voices }] = await Promise.all([loadChain(), clients()]);
    return proven && isRealBuyerList(voices, asset, proven.entry, askedAt);
  }, [proven?.entry]);
  return (
    <>
      <p role="status">
        {!proven ? (
          <strong>They haven’t shown that they bought it.</strong>
        ) : real.state === "loading" ? (
          "They say they bought it too. Checking that against the coin’s public trades…"
        ) : real.state === "failed" ? (
          `They say they bought it too, but we couldn’t check. ${real.message}`
        ) : real.value ? (
          <>
            <strong>They proved they bought this coin too, and got back {proven.underTen ? "under 10%" : "10% or more"}.</strong> Nothing shows which buyer they are.{" "}
            {proven.earlier > 0 && `The same buyer has made ${proven.earlier} other ${proven.earlier === 1 ? "promise" : "promises"} on it.`}
          </>
        ) : (
          <strong>They say they bought it, but their buyer list doesn’t match all of the coin’s public trades. Don’t count on it.</strong>
        )}
      </p>
      <p>They could be the seller. Then they’d keep the rest of your money.</p>
    </>
  );
}

function CopyLink({ id, until }: { id: number; until: string }) {
  const [copied, setCopied] = useState(false);
  const link = useRef<HTMLInputElement>(null);
  const url = `${location.origin}/ask/${id}`;
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => link.current?.select(), // not allowed here, so leave it ready to copy by hand
    );
  return (
    <div className="deal-side">
      <label htmlFor="link">Send them this link</label>
      <div className="deal-link">
        <input id="link" ref={link} readOnly value={url} onFocus={(e) => e.target.select()} />
        <button type="button" className="button" onClick={copy}>
          <span role="status">{copied ? "Copied" : "Copy it"}</span>
        </button>
      </div>
      <p>They have until {until}.</p>
    </div>
  );
}
