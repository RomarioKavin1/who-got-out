import { type Asset, assetKey, badgeText, type Buyer, buildBuyerTree, fetchTrades, findSnapshot, formatXlm, fromHex, gotOut, quickReport, type Snapshot, snapshotReport, tally, toHex } from "@who-got-out/core";
import { messageOf, People, useLoad } from "@who-got-out/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { loadChain } from "../chain.ts";
import { CONTRACT, DATA, FIRST_COIN, testnetContract } from "../data.ts";
import { type Mention, mentioned } from "../mentions.ts";

/** Real coins the page shows by itself, until someone types their own. */
const SHOWN = ["XMAS", "HOPE", "SANTA", "GREENLIGHT"].filter((code) => DATA.snapshots.some((s) => s.code === code));
const LOOK_MS = 6500;
const ROUNDS = 2;

/** Types each coin's name in turn, the way a visitor could. */
function useShow(onCoin: (m: Mention) => void) {
  const [text, setText] = useState(FIRST_COIN.code);
  const [running, setRunning] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const done = useRef(onCoin);
  done.current = onCoin;
  useEffect(() => {
    if (!running) return;
    let timer = 0;
    const wait = (ms: number) => new Promise<void>((r) => (timer = window.setTimeout(r, ms)));
    let on = true;
    void (async () => {
      let shown = SHOWN[0]!;
      for (let i = 1; i <= SHOWN.length * ROUNDS && on; i++) {
        await wait(LOOK_MS);
        // Nobody is looking, or they've scrolled past.
        while (on && (document.hidden || scrollY > innerHeight / 2)) await wait(500);
        const next = SHOWN[i % SHOWN.length]!;
        for (let n = shown.length - 1; n >= 0 && on; n--) (setText(shown.slice(0, n)), await wait(55));
        for (let n = 1; n <= next.length && on; n++) (setText(next.slice(0, n)), await wait(110));
        if (on) done.current(mentioned(next)!);
        shown = next;
      }
    })();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [running]);
  return { text, setText, running, stop: () => setRunning(false) };
}

/** Counts the coin again from raw trades, in this browser, and compares the result with the contract. */
function Recount({ coin }: { coin: Snapshot }) {
  const [said, setSaid] = useState<string>();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { VoicesClient } = await loadChain();
      const [{ trades }, list] = await Promise.all([
        fetchTrades(coin, { range: coin.range, onPage: (n) => setSaid(`Counting… ${n.toLocaleString("en")} trades`) }),
        new VoicesClient(CONTRACT).summary(fromHex(coin.entry)),
      ]);
      const { buyers } = tally(trades);
      const same = list && toHex(buildBuyerTree(coin, coin.range, buyers).root) === list.buyerRoot;
      setSaid(same ? `You counted ${trades.length.toLocaleString("en")} trades. The list on the contract matches.` : "Your count doesn’t match the list on the contract.");
    } catch (e) {
      setSaid(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="button" onClick={run} disabled={busy}>
        Check it on-chain
      </button>
      {said && (
        <p role="status" className="see-check">
          {said} <a href={testnetContract()} target="_blank" rel="noreferrer">The contract</a>
        </p>
      )}
    </>
  );
}

/** A coin's buyers: from our saved list, or counted now if nobody has measured it. */
async function look(asset: Asset): Promise<{ text: string; buyers?: Buyer[] }> {
  const known = findSnapshot(asset, DATA);
  if (known) return { text: badgeText(snapshotReport(known, DATA)), buyers: await DATA.buyers!(known) };
  const r = await quickReport(asset, DATA);
  if (!r) return { text: "no such coin on Stellar" };
  return { text: badgeText(r), buyers: r.money.state === "counted" ? r.money.buyers : undefined };
}

/** Type a coin, and watch who got out. */
export function See({ onCoin }: { onCoin: (coin: Asset) => void }) {
  const [about, setAbout] = useState<Mention | undefined>({ asset: FIRST_COIN, named: true });
  const [you, setYou] = useState<Buyer>();
  const choose = (m: Mention | undefined) => {
    if (m && about && assetKey(m.asset) === assetKey(about.asset)) return;
    setAbout(m);
    setYou(undefined);
    if (m) onCoin(m.asset);
  };
  const show = useShow(choose);
  const input = useRef<HTMLInputElement>(null);
  const key = about && assetKey(about.asset);
  const [answer, retry] = useLoad(async () => (about ? look(about.asset) : null), [key]);
  // The old crowd stays on screen until the new one is ready to take its place.
  const last = useRef<{ key?: string; buyers: Buyer[] }>({ buyers: [] });
  if (answer.state === "ready" && answer.value) last.current = { key, buyers: answer.value.buyers ?? [] };
  const { buyers } = last.current;
  const ready = answer.state === "ready" && last.current.key === key;
  const none = buyers.filter((b) => !b.back).length;
  const out = buyers.filter(gotOut).length;
  const measured = about && findSnapshot(about.asset, DATA);

  const read = (e: FormEvent) => {
    e.preventDefault();
    show.stop();
    choose(mentioned(show.text));
  };
  return (
    <section className="see" id="see">
      <form className="see-ask" onSubmit={read}>
        <label htmlFor="coin">What did they tell you to buy?</label>
        <div className={show.running ? "see-box see-typing" : "see-box"} onClick={(e) => e.target === e.currentTarget && input.current?.focus()}>
          <input
            ref={input}
            id="coin"
            value={show.text}
            placeholder="Type a coin, or paste the message"
            autoComplete="off"
            spellCheck={false}
            onFocus={(e) => (show.stop(), e.target.select())}
            onChange={(e) => {
              show.stop();
              show.setText(e.target.value);
              const m = mentioned(e.target.value);
              // Coins we've counted answer as you type. Others are looked up when you ask.
              if (m && findSnapshot(m.asset, DATA)) choose(m);
            }}
          />
          {show.running && <i className="see-caret" aria-hidden />}
          <span className="see-hint" onClick={() => input.current?.focus()}>
            {show.text.length < 14 && "Type any coin, or paste the message"}
          </span>
          <button type="submit" className="button primary">
            See who got out
          </button>
        </div>
      </form>

      <h1>
        <span role="status">
        {!about ? (
          "We don’t recognise a Stellar coin in that. Paste a link to it, or its full id."
        ) : answer.state === "failed" ? (
          answer.message
        ) : !ready ? (
          "Counting…"
        ) : buyers.length ? (
          <>
            <span className="back">{out.toLocaleString("en")}</span> of {buyers.length.toLocaleString("en")} got their money back so far.
          </>
        ) : (
          `${about.named ? "A coin named " : ""}${about.asset.code}: ${answer.value?.text}`
        )}
        </span>
      </h1>
      {answer.state === "failed" && (
        <button type="button" className="button see-again" onClick={retry}>
          Try again
        </button>
      )}

      {about && buyers.length > 0 && (
        <>
          <div className="see-crowd">
            <People buyers={buyers} picked={you?.account} onPick={setYou} label={`${buyers.length} people, one for each account that bought ${about.asset.code}. ${out} got their money back and stand apart.`} />
          </div>
          <div className="see-foot">
            <p role="status">
              {you
                ? `Paid ${formatXlm(you.paid)} XLM. Got ${you.back ? `${formatXlm(you.back)} XLM` : "nothing"} back so far.`
                : `${none ? `${none.toLocaleString("en")} haven’t sold yet. ` : ""}Tap anyone.`}
            </p>
            <Link to={`/coin/${about.asset.code}-${about.asset.issuer}`}>More about {about.asset.code}</Link>
            {measured && <Recount key={measured.entry} coin={measured} />}
            <a href="#ask" className="button primary">
              Ask them to buy it back
            </a>
          </div>
        </>
      )}
    </section>
  );
}
