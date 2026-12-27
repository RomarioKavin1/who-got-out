import { parseAsset } from "@who-got-out/core";
import { messageOf, Problem } from "@who-got-out/ui";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { BUYBACK, testnetContract } from "../data.ts";
import { ask, type LogLine } from "../deals.ts";
import { Stake } from "../sections/Stake.tsx";
import { Log } from "../sections/Log.tsx";

const MOST = 5000; // a test account gets 10,000
const xlm = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });

/** Set your terms, and get a link to send to whoever told you to buy. */
export function Ask() {
  const real = parseAsset(useSearchParams()[0].get("coin") ?? "");
  const code = real?.code ?? "PRACTICE";
  const [spend, setSpend] = useState("100");
  const [price, setPrice] = useState("50");
  const [log, setLog] = useState<LogLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const [s, p] = [Number(spend), Number(price)];
  const possible = Number.isInteger(s) && Number.isInteger(p) && p > 0 && s >= p && s <= MOST;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLog([]);
    try {
      const id = await ask({ code, spend: `${s}`, price: `${p}` }, (l) => setLog((all) => [...(all ?? []), l]));
      navigate(`/ask/${id}`);
    } catch (e) {
      setError(messageOf(e));
      setLog(null);
    }
  };

  return (
    <>
      <title>Would you buy it back? · Who Got Out</title>
      <h1 className="quote">Would you buy it back from me{possible ? (p * 2 === s ? " at half price" : ` for ${xlm(p)} XLM`) : ""}?</h1>
      <p className="lead left">Ask whoever told you to buy {real ? code : "a coin"}. They lock the money, or they don’t.</p>
      <form className="left stack stack-l ask-form" onSubmit={submit}>
        <div className="stack wide">
          <label htmlFor="spend">You’d spend, in XLM</label>
          <input id="spend" inputMode="numeric" value={spend} onChange={(e) => setSpend(e.target.value.trim())} disabled={!!log} />
        </div>
        <div className="stack wide">
          <label htmlFor="price">They’d buy it back for</label>
          <input id="price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.trim())} disabled={!!log} />
        </div>
        <button type="submit" className="button primary" disabled={!possible || !!log}>
          {log ? "Asking… (about 20 seconds)" : "Get a link to send them"}
        </button>
        {!possible && <p role="alert">Use whole numbers up to {xlm(MOST)}, and don’t ask for more than you’d spend.</p>}
        {error && <Problem message={error} />}
        {log && <Log lines={log} />}
        <p className="small">
          This runs on Stellar’s test network with free test money, through <a href={testnetContract(BUYBACK)}>an unaudited contract</a>.{" "}
          {real ? `${code} isn’t on that network, so we issue a test copy.` : "We issue a test coin for it."} No wallet needed.
        </p>
      </form>
      <figure className="ask-stake stack">
        <Stake spend={possible ? s : 100} price={possible ? p : 50} state="asked" />
        <figcaption className="lead">{possible && (s > p ? `If they say yes, you could still lose ${xlm(s - p)} XLM.` : "If they say yes, they’d pay you back in full.")}</figcaption>
      </figure>
      <p className="reading">
        They get 24 hours to answer. Then you get an hour to buy, and 24 hours to change your mind. <Link to="/how#buyback">How it works, and what can still go wrong</Link>
      </p>
    </>
  );
}
