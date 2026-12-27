import { type Asset, assetKey, badgeText, snapshotReport } from "@who-got-out/core";
import { CoinDetails } from "@who-got-out/ui";
import { useEffect, useRef, useState } from "react";
import { CONTRACT, DATA, FIRST_COIN } from "../data.ts";

const coinNamed = (code: string) => DATA.snapshots.find((s) => s.code === code) ?? FIRST_COIN;
/** Messages of the kind the extension reads. The coins and what it says about them are real. */
const POSTS = [
  { before: "Last chance to get", code: "XMAS", after: "before it lists!" },
  { before: "My cousin put rent money into", code: "HOPE", after: "and says it’s going up." },
  { before: "Everyone’s moving to", code: "SANTA", after: "tonight, don’t miss it." },
];
const EVERY_MS = 5000;
/** A real page the extension answers on. */
const FIRST_PAGE = `https://stellar.expert/explorer/public/asset/${FIRST_COIN.code}-${FIRST_COIN.issuer}`;

/** What the extension does to a page, with its real badge and real panel. */
function Demo() {
  const [n, setN] = useState(0);
  const [open, setOpen] = useState<Asset>();
  const badge = useRef<HTMLButtonElement>(null);
  const moving = !open && !matchMedia("(prefers-reduced-motion: reduce)").matches && n < POSTS.length * 2;
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => document.activeElement !== badge.current && setN((i) => i + 1), EVERY_MS);
    return () => clearInterval(timer);
  }, [moving]);
  const post = POSTS[n % POSTS.length]!;
  const coin = coinNamed(post.code);
  const close = () => (setOpen(undefined), badge.current?.focus());
  return (
    <div className="ext-demo" onKeyDown={(e) => open && e.key === "Escape" && close()}>
      <p className="ext-post" key={n}>
        {post.before} {post.code}{" "}
        <button ref={badge} type="button" className="badge" aria-expanded={!!open} onClick={() => (open ? close() : setOpen({ code: coin.code, issuer: coin.issuer }))}>
          {badgeText(snapshotReport(coin, DATA))}
        </button>{" "}
        {post.after}
      </p>
      {open && (
        <section className="panel ext-panel" aria-label={`Who Got Out: ${open.code}`}>
          <div className="panel-bar">
            <strong>Who Got Out</strong>
            <button type="button" className="button" onClick={close}>
              Close
            </button>
          </div>
          <CoinDetails key={assetKey(open)} asset={open} named data={DATA} contract={CONTRACT} site="" heading="h2" />
        </section>
      )}
    </div>
  );
}

export function GetExtension() {
  return (
    <section className="band band-ink" id="extension" tabIndex={-1}>
      <h2 className="deal-question">It works on every page you read.</h2>
      <Demo />
      <div className="see-foot">
        <p>Tap the badge. The messages are examples, the figures are real. Only coin ids leave your device, never the page.</p>
        <a href="/who-got-out-extension.zip" download className="button">
          Download the extension
        </a>
      </div>
      <details>
        <summary>How to add it to Chrome, Brave or Edge</summary>
        <ol className="ext-steps">
          <li>Unzip the file.</li>
          <li>Open chrome://extensions and turn on Developer mode.</li>
          <li>Choose Load unpacked, and pick the unzipped folder.</li>
          <li>
            <a href={FIRST_PAGE} target="_blank" rel="noreferrer">
              Open a page about {FIRST_COIN.code}
            </a>{" "}
            and look for the badge.
          </li>
        </ol>
      </details>
    </section>
  );
}
