import { type Asset, assetKey, badgeText, type Buyer, findSnapshot, formatXlm, gotOut, type Match, quickReport, scanText, scanUrl, type Snapshot, snapshotReport } from "@who-got-out/core";
import { CoinDetails, Crowd, ExitNow, messageOf, Problem, RoundTrip, useLoad } from "@who-got-out/ui";
import { type FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CONTRACT, DATA, FIRST_COIN } from "../data.ts";

const tip = (code: string) => `You should buy ${code}. Everyone’s getting in.`;
const EXAMPLE = tip(FIRST_COIN.code);
const OTHERS = ["XMAS", "HOPE", "GREENLIGHT"];

const names = new Map<string, Asset[]>();
// Coins we counted come first, then widely held ones.
for (const { code, issuer } of [...DATA.snapshots, ...DATA.known]) names.set(code, [...(names.get(code) ?? []), { code, issuer }]);

interface Mention {
  asset: Asset;
  named: boolean;
  /** Where in the message its badge goes. */
  end: number;
}

/** The coins in a message, found by the same code the extension runs on every page. */
function mentions(text: string): Mention[] {
  const found: Match[] = scanText(text, names, true);
  for (const m of text.matchAll(/https?:\/\/\S+/g)) {
    const link = scanUrl(m[0]);
    if (link) found.push({ ...link, start: m.index, end: m.index + m[0].length });
  }
  const out = new Map<string, Mention>();
  for (const f of found) {
    if (f.kind === "account") continue;
    const asset = f.kind === "asset" ? f.asset : f.assets[0]!;
    // An address says which coin is meant. A name on its own doesn't.
    if (f.kind === "asset" || !out.has(assetKey(asset))) out.set(assetKey(asset), { asset, named: f.kind === "name", end: f.end });
  }
  // After the full stop or question mark, so the sentence stays whole.
  for (const m of out.values()) m.end += /^[.,;:!?…)"'’”]*/.exec(text.slice(m.end))![0].length;
  return [...out.values()].sort((a, b) => a.end - b.end);
}

/** The coin the page is about: the first one we counted, or else the first one mentioned. */
const subject = (found: Mention[]) => (found.find((m) => findSnapshot(m.asset, DATA)) ?? found[0])?.asset;

function Badge({ asset, named, open, onOpen }: Mention & { open: boolean; onOpen: () => void }) {
  const known = findSnapshot(asset, DATA);
  const [text, setText] = useState(known ? badgeText(snapshotReport(known, DATA)) : "…");
  useEffect(() => {
    if (known) return;
    let current = true;
    quickReport(asset, DATA).then(
      (r) => current && setText(r ? badgeText(r) : "no such coin on Stellar"),
      (e) => current && setText(messageOf(e)),
    );
    return () => void (current = false);
  }, [asset.code, asset.issuer]);
  return (
    <button type="button" className="badge" aria-expanded={open} onClick={onOpen}>
      {named ? `A coin named ${asset.code}` : asset.code}: {text}
    </button>
  );
}

/** Everyone who bought before you. Pick one and find out how it went for them. */
function Answer({ coin }: { coin: Snapshot }) {
  const [buyers, retry] = useLoad(() => DATA.buyers!(coin), [coin.entry]);
  const [you, setYou] = useState<Buyer>();
  if (buyers.state === "failed") return <Problem message={buyers.message} retry={retry} />;
  const list = buyers.state === "ready" ? buyers.value : [];
  const out = list.filter(gotOut).length;
  const none = list.filter((b) => !b.back).length;
  return (
    <div className="card answer">
      <h2>
        {coin.buyers.toLocaleString("en")} accounts bought {coin.code}. {buyers.state === "ready" && <span className="back">{out.toLocaleString("en")} got their money back so far.</span>}
      </h2>
      <div className="crowd">
        {list.length ? (
          <Crowd buyers={list} label={`${list.length} dots, one for each account that bought ${coin.code}. ${out} got their money back.`} picked={you?.account} onPick={setYou} drain="now" />
        ) : (
          <canvas aria-hidden className="crowd-wait" />
        )}
      </div>
      <div className="answer-foot">
        <div className="stack">
        <p role="status">
          {you
            ? `You’d have paid ${formatXlm(you.paid)} XLM and got ${you.back ? `${formatXlm(you.back)} XLM` : "nothing"} back so far.`
            : `${none ? `${none.toLocaleString("en")} haven’t sold any for XLM yet, which counts as nothing back. ` : ""}Tap a dot to see how it went for that buyer.`}
        </p>
        {you && <ExitNow asset={coin} account={you.account} />}
        </div>
        <button type="button" className="button" disabled={!list.length} onClick={() => setYou(list[Math.floor(Math.random() * list.length)])}>
          {you ? "Be someone else" : "Pick one for me"}
        </button>
      </div>
      <RoundTrip asset={coin} report={snapshotReport(coin, DATA)} />
    </div>
  );
}

/** Someone tells you about a coin, and the extension answers. Any message works, not only ours. */
export function Message({ onCoin }: { onCoin: (coin: Asset) => void }) {
  const [text, setText] = useState(EXAMPLE);
  const [open, setOpen] = useState<Mention>();
  const bubble = useRef<HTMLParagraphElement>(null);
  const found = useMemo(() => mentions(text), [text]);
  const coin = subject(found);
  const measured = coin && findSnapshot(coin, DATA);

  const show = (next: string) => {
    setText(next);
    const about = subject(mentions(next));
    if (about) onCoin(about);
    setOpen(undefined);
    // On a phone the answer is below what they just typed in.
    bubble.current?.scrollIntoView({ block: "nearest" });
  };
  const read = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("message")).trim();
    if (!next) return;
    show(next);
    e.currentTarget.reset();
  };
  const close = () => {
    setOpen(undefined);
    bubble.current?.querySelector("button")?.focus();
  };

  let from = 0;
  return (
    <section className="split hero">
      <div className="stack stack-l words">
        <h1 className="headline">
          <span>Someone says buy. </span>
          <span>See who got out.</span>
        </h1>
        <p className="lead">Paste the message that told you to buy a Stellar coin. You’ll see what happened to everyone who bought first, and what you’d get back today.</p>
        <form className="composer" onSubmit={read}>
          <input name="message" aria-label="Paste a message you got" placeholder="Paste a message you got" autoComplete="off" spellCheck={false} />
          <button type="submit" className="button primary">
            Read it
          </button>
        </form>
        <p className="small">The message stays on this device. Only the coin’s public id is looked up.</p>
        <p>
          On a computer, <a href="#extension">the browser extension</a> does this on every page you read.
        </p>
      </div>

      <div className="chat">
        <p className="bubble" ref={bubble}>
          {found.map((m) => {
            const before = text.slice(from, m.end);
            from = m.end;
            return (
              <Fragment key={assetKey(m.asset)}>
                {before} <Badge {...m} open={open?.asset === m.asset} onOpen={() => (open?.asset === m.asset ? close() : setOpen(m))} />
              </Fragment>
            );
          })}
          {text.slice(from)}
        </p>

        {open ? (
          <section className="panel card" onKeyDown={(e) => e.key === "Escape" && close()} aria-label={`Who Got Out: ${open.asset.code}`}>
            <div className="panel-bar">
              <span className="small">The extension’s panel</span>
              <button type="button" className="button" onClick={close}>
                Close
              </button>
            </div>
            <CoinDetails key={assetKey(open.asset)} asset={open.asset} named={open.named} data={DATA} contract={CONTRACT} site="" heading="h2" />
          </section>
        ) : (
          measured ? (
            <Answer key={measured.entry} coin={measured} />
          ) : (
            coin && (
              <div className="card">
                <RoundTrip key={assetKey(coin)} asset={coin} />
              </div>
            )
          )
        )}
        <p role="status" className={found.length ? "sr-only" : "card"}>
          {found.length
            ? `${found.length} ${found.length === 1 ? "coin" : "coins"} found`
            : "We don’t recognise a Stellar coin in that message. Paste a link to the coin or its full id, or try one we’ve counted:"}
        </p>

        {!found.length && (
          <div className="row">
            {OTHERS.map((code) => (
              <button key={code} type="button" className="button" onClick={() => show(tip(code))}>
                {code}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
