import { type Asset, findSnapshot } from "@who-got-out/core";
import { messageOf, Problem } from "@who-got-out/ui";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { BUYBACK, DATA, testnetContract } from "../data.ts";
import { ask, type LogLine } from "../deals.ts";
import { Log } from "./Log.tsx";
import { Money } from "./Money.tsx";

const MOST = 5000; // a test account gets 10,000
const xlm = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });

/** Set your terms, and get a link to send to whoever told you to buy. */
export function AskForm({ real, heading: Heading }: { real?: Asset | null; heading: "h1" | "p" }) {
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
    <form className="ask-form" onSubmit={submit}>
      <Heading className="bubble yours">Would you buy {real ? code : "it"} back from me{possible ? ` for ${xlm(p)} XLM` : ""}?</Heading>
      <div className="ask-terms">
        <div>
          <label htmlFor="spend">You’d spend</label>
          <span className="amount">
            <input id="spend" inputMode="numeric" autoComplete="off" value={spend} onChange={(e) => setSpend(e.target.value.trim())} disabled={!!log} />
            XLM
          </span>
        </div>
        <div>
          <label htmlFor="price">They’d buy it back for</label>
          <span className="amount">
            <input id="price" inputMode="numeric" autoComplete="off" value={price} onChange={(e) => setPrice(e.target.value.trim())} disabled={!!log} />
            XLM
          </span>
        </div>
      </div>
      {possible ? (
        <Money spend={s} price={p} state="asked" onPrice={log ? undefined : (n) => setPrice(`${n}`)} />
      ) : (
        <p role="alert" className="notice">
          Use whole numbers up to {xlm(MOST)}, and don’t ask for more than you’d spend.
        </p>
      )}
      {real && findSnapshot(real, DATA)?.profile.issuerPower === "can freeze and take back" && (
        <p className="notice">{code}’s issuer can take coins back out of people’s accounts. With the real coin, they could take yours before you’re paid, and then the promise is worth nothing.</p>
      )}
      <button type="submit" className="button primary" disabled={!possible || !!log}>
        {log ? "Asking… (about 20 seconds)" : "Get a link to send them"}
      </button>
      {error && <Problem message={error} />}
      {log && <Log lines={log} />}
      <p className="small">
        Runs on Stellar’s test network with free test money, through <a href={testnetContract(BUYBACK)}>an unaudited contract</a>.{" "}
        {real ? `${code} isn’t on that network, so we issue a test copy.` : "We issue a test coin for it."} No wallet needed.
      </p>
    </form>
  );
}
