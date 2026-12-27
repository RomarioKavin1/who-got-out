import { type Asset, roundTrip, roundTripText } from "@who-got-out/core";
import { useState } from "react";
import { useLoad } from "./hooks.ts";

const SIZES = [10, 100, 500];

/** What you'd have left if you bought right now and sold straight back. The bar is to scale. */
export function RoundTrip({ asset }: { asset: Asset }) {
  const [spend, setSpend] = useState(100);
  const [left, retry] = useLoad((signal) => roundTrip(asset, String(spend), signal), [asset.code, asset.issuer, spend]);
  const back = left.state === "ready" ? Number(left.value ?? 0) : 0;
  return (
    <section className="trip" aria-label="If you bought now">
      <div className="trip-sizes" role="group" aria-label="How much you’d spend">
        <span>If you spend</span>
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
    </section>
  );
}
