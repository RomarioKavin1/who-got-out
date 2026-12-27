import { type Asset, findSnapshot, roundTrip, someXlm } from "@who-got-out/core";
import { messageOf, Problem, useLoad } from "@who-got-out/ui";
import { type FormEvent, useState } from "react";
import { DATA } from "../data.ts";
import { ask, type LogLine } from "../deals.ts";
import { Chain } from "./Chain.tsx";
import { Stage } from "./Stage.tsx";

const MOST = 5000; // a test account gets 10,000
const xlm = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });

interface Props {
  real?: Asset | null;
  heading: "h1" | "h2";
  /** The question is on the ledger, with this number. */
  onAsked: (id: number) => void;
}

/** Set your terms, and ask on-chain. */
export function AskForm({ real, heading: Heading, onAsked }: Props) {
  const code = real?.code ?? "PRACTICE";
  const [spend, setSpend] = useState("100");
  const [price, setPrice] = useState("50");
  const [log, setLog] = useState<LogLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [s, p] = [Number(spend), Number(price)];
  const possible = Number.isInteger(s) && Number.isInteger(p) && p > 0 && s >= p && s <= MOST;
  const [today] = useLoad(async (signal) => (real && possible ? roundTrip(real, `${s}`, signal) : undefined), [real?.code, real?.issuer, possible ? s : 0]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLog([]);
    try {
      onAsked(await ask({ code, spend: `${s}`, price: `${p}` }, (l) => setLog((all) => [...(all ?? []), l])));
    } catch (e) {
      setError(messageOf(e));
      setLog(null);
    }
  };

  return (
    <form className="deal" onSubmit={submit}>
      <Heading className="deal-question">
        Would you buy {real ? code : "it"} back from me for{" "}
        <input className="blank" aria-label="They’d buy it back for" inputMode="numeric" autoComplete="off" value={price} size={Math.max(1, price.length)} onChange={(e) => setPrice(e.target.value.trim())} disabled={!!log} /> XLM?
      </Heading>
      <Stage step="before" code={code} spend={s} price={p || 0} />
      <div className="deal-terms">
        <input
          type="range"
          aria-label="Drag to change how much they’d pay back"
          aria-valuetext={`${xlm(p)} of ${xlm(s)} XLM`}
          min={1}
          max={possible ? s : 100}
          value={possible ? p : 50}
          style={{ "--share": `${possible ? (s === 1 ? 100 : ((p - 1) / (s - 1)) * 100) : 50}%` } as React.CSSProperties}
          onChange={(e) => setPrice(e.target.value)}
          disabled={!!log}
        />
        {possible ? (
          <p>
            I’d spend <input className="blank" aria-label="You’d spend" inputMode="numeric" autoComplete="off" value={spend} size={Math.max(1, spend.length)} onChange={(e) => setSpend(e.target.value.trim())} disabled={!!log} /> XLM.
            {today.state === "ready" && today.value !== undefined && ` Selling it straight back today would get me ${today.value === null || Number(today.value) === 0 ? "nothing" : someXlm(today.value)}.`}
          </p>
        ) : (
          <p role="alert">
            I’d spend <input className="blank" aria-label="You’d spend" inputMode="numeric" autoComplete="off" value={spend} size={Math.max(1, spend.length)} onChange={(e) => setSpend(e.target.value.trim())} /> XLM. Use whole numbers up to {xlm(MOST)}, and don’t ask for more than you’d spend.
          </p>
        )}
      </div>
      {real && findSnapshot(real, DATA)?.profile.issuerPower === "can freeze and take back" && (
        <p>{code}’s issuer can take coins back out of people’s accounts. With the real coin, they could take yours before you’re paid, and then the promise is worth nothing.</p>
      )}
      <div className="deal-next">
        <button type="submit" className="button primary" disabled={!possible || !!log}>
          {log ? "Asking on Stellar…" : "Ask on-chain"}
        </button>
        <p>Free test money{real ? ` and a test copy of ${code}` : ""}. No wallet.</p>
      </div>
      {error && <Problem message={error} />}
      {log && <Chain lines={log} busy="Waiting for the next ledger…" />}
    </form>
  );
}
