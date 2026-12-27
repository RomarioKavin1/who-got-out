import { type Asset, assetKey, badgeText, findSnapshot, type Match, quickReport, scanText, scanUrl, snapshotReport } from "@who-got-out/core";
import { CoinDetails, messageOf } from "@who-got-out/ui";
import { type FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CONTRACT, DATA } from "../data.ts";

const EXAMPLE = "You should buy GREENLIGHT. Everyone’s getting in.";
/** Long enough to read the message first, as you would anywhere else. */
const PAUSE_MS = 1100;

const names = new Map<string, Asset[]>();
for (const { code, issuer } of DATA.snapshots) names.set(code, [...(names.get(code) ?? []), { code, issuer }]);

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

/** Someone tells you about a coin, and the extension answers. Any message works, not only ours. */
export function Message() {
  const [text, setText] = useState(EXAMPLE);
  const [editing, setEditing] = useState(false);
  const [answered, setAnswered] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [open, setOpen] = useState<Mention>();
  const badges = useRef<HTMLHeadingElement>(null);
  const found = useMemo(() => mentions(text), [text]);

  useEffect(() => {
    const t = setTimeout(() => setAnswered(true), PAUSE_MS);
    return () => clearTimeout(t);
  }, []);

  const read = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("message")).trim();
    setText(next || EXAMPLE);
    setEditing(false);
    setOpen(undefined);
  };
  const close = () => {
    setOpen(undefined);
    badges.current?.querySelector("button")?.focus();
  };

  let from = 0;
  return (
    <>
      <p className="message-from">{text === EXAMPLE ? "Say someone sends you this" : "Your message"}</p>
      <h1 className={text.length > 90 || /\S{25}/.test(text) ? "message message-long" : "message"} ref={badges}>
        {found.map((m) => {
          const before = text.slice(from, m.end);
          from = m.end;
          return (
            <Fragment key={assetKey(m.asset)}>
              {before}{" "}
              <span className={answered ? "answer-in" : "answer-wait"}>
                <Badge {...m} open={open?.asset === m.asset} onOpen={() => (open?.asset === m.asset ? close() : setOpen(m))} />
              </span>
            </Fragment>
          );
        })}
        {text.slice(from)}
      </h1>

      <div className="message-side stack stack-l">
        <p className="lead" role="status">
          {found.length
            ? "Who Got Out is a browser extension. It spots Stellar coins in whatever you’re reading, and tells you what happened to the people who bought first."
            : "No Stellar coin in that message. A name alone only works for coins we’ve counted, because anyone can reuse a name. Try a coin’s full id (CODE:ISSUER) or a link to it."}
        </p>
        {editing ? (
          <form className="stack wide" onSubmit={read}>
            <label htmlFor="message">Paste a message, a link or a coin’s id</label>
            <textarea id="message" name="message" rows={4} defaultValue={text === EXAMPLE ? "" : text} autoFocus spellCheck={false} />
            <button type="submit" className="button primary">
              Read it
            </button>
          </form>
        ) : (
          <div className="row">
            <a href="#extension" className="button primary">
              Get the extension
            </a>
            <button type="button" className="button primary" onClick={() => setEditing(true)}>
              Try your own message
            </button>
          </div>
        )}
        <p className="small">What you paste stays on this device. Only a coin’s public id is ever looked up.</p>
      </div>

      {open && (
        <section className="panel message-panel" aria-label={`Who Got Out: ${open.asset.code}`}>
          <div className="panel-bar">
            <span className="small">The extension’s panel</span>
            <button type="button" className="button" onClick={close}>
              Close
            </button>
          </div>
          <CoinDetails key={assetKey(open.asset)} asset={open.asset} named={open.named} data={DATA} contract={CONTRACT} site="" heading="h2" />
        </section>
      )}
    </>
  );
}
