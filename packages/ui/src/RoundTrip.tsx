import { type Asset, assetKey, type CoinReport, replyText, roundTrip, roundTripText } from "@who-got-out/core";
import { useState } from "react";
import { YourExit } from "./Exit.tsx";
import { useLoad } from "./hooks.ts";

const SIZES = [10, 100, 500];

/** Where others can open a coin's page, unless the website only runs on this computer. */
function publicLink(asset: Asset, site: string): string | undefined {
  const url = new URL(`/coin/${assetKey(asset).replace(":", "-")}`, site || location.origin);
  return /^(localhost|127\.|\[::1\])/.test(url.hostname) ? undefined : url.href;
}

interface Props {
  asset: Asset;
  /** What happened to its buyers, if we know, for the reply. */
  report?: CoinReport;
  /** Where the website is. Empty on the website itself. */
  site?: string;
}

/** What you'd have left if you bought right now and sold straight back. The bar is to scale. */
export function RoundTrip({ asset, report, site = "" }: Props) {
  const [spend, setSpend] = useState(100);
  const [left, retry] = useLoad((signal) => roundTrip(asset, String(spend), signal), [asset.code, asset.issuer, spend]);
  const back = left.state === "ready" ? Number(left.value ?? 0) : 0;
  return (
    <section className="trip" aria-label="If you bought now">
      <div className="trip-sizes" role="group" aria-label="How much you’d spend">
        <span>If you spent</span>
        {SIZES.map((n) => (
          <button key={n} type="button" className="button" aria-pressed={n === spend} onClick={() => setSpend(n)}>
            {n} XLM
          </button>
        ))}
      </div>
      <div className="trip-bar" aria-hidden>
        <div style={{ width: `${Math.min(1, back / spend) * 100}%` }} />
      </div>
      <p className="lead" role="status">
        {left.state === "loading" && "Checking today’s prices…"}
        {left.state === "failed" && left.message}
        {left.state === "ready" && roundTripText(asset.code, String(spend), left.value)}
      </p>
      {left.state === "failed" ? (
        <button type="button" className="button" onClick={retry}>
          Try again
        </button>
      ) : (
        <p className="small">Live from Stellar’s exchange. Nothing is bought, and prices can change.</p>
      )}
      {left.state === "ready" && (
        <Reply key={spend} text={() => replyText(asset, String(spend), left.value, new Date(), report, publicLink(asset, site))} />
      )}
      <YourExit asset={asset} />
    </section>
  );
}

/** Something to paste back where the coin was recommended. It stays on screen, so you see what you're about to send. */
function Reply({ text }: { text: () => string }) {
  const [reply, setReply] = useState<{ text: string; copied: boolean }>();
  const copy = async () => {
    const made = text();
    const copied = await navigator.clipboard.writeText(made).then(
      () => true,
      () => false, // some websites forbid it, so it can be copied by hand
    );
    setReply({ text: made, copied });
  };
  return (
    <>
      <button type="button" className="button" onClick={copy}>
        Copy a reply
      </button>
      {reply && (
        <>
          <p className="bubble yours reply">{reply.text}</p>
          <p className="small" role="status">
            {reply.copied ? "Copied. Paste it where they told you to buy." : "Your browser didn’t allow copying here. Select the text above to copy it."}
          </p>
        </>
      )}
    </>
  );
}
