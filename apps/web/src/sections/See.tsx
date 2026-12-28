import { type Asset, assetKey, badgeText, type Buyer, findSnapshot, gotOut, quickReport, snapshotReport } from "@who-got-out/core";
import { BuyerCrowd, useLoad } from "@who-got-out/ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { DATA, FIRST_COIN } from "../data.ts";
import { type Mention, mentioned } from "../mentions.ts";
import { Recount } from "./Recount.tsx";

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
  const choose = (m: Mention | undefined) => {
    if (m && about && assetKey(m.asset) === assetKey(about.asset)) return;
    setAbout(m);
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
        <BuyerCrowd buyers={buyers} asset={about.asset}>
          <Link to={`/coin/${about.asset.code}-${about.asset.issuer}`}>More about {about.asset.code}</Link>
          {measured && <Recount key={measured.entry} coin={measured} />}
          <a href="#ask" className="button primary">
            Ask them to buy it back
          </a>
        </BuyerCrowd>
      )}
    </section>
  );
}
