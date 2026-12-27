import { assetKey, fetchIssued, formatShare, formatXlm, isAccount, type Asset, scanText, scanUrl, snapshotTotals } from "@who-got-out/core";
import { messageOf } from "@who-got-out/ui";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ACCOUNTS, DATA } from "../data.ts";

const coins = DATA.snapshots.map((s) => ({ ...s, totals: snapshotTotals(s) }));
const paid = coins.reduce((n, c) => n + c.totals.paid, 0n);
const back = coins.reduce((n, c) => n + c.totals.back, 0n);
const asOf = new Date(coins[0]!.until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Reads whatever people are likely to paste: CODE:ISSUER, an explorer link, an issuer, or a name we know. */
async function lookUp(text: string): Promise<Asset[]> {
  const found = scanUrl(text) ?? scanText(text)[0];
  if (found?.kind === "asset") return [found.asset];
  if (found?.kind === "account" || isAccount(text)) return fetchIssued(found?.kind === "account" ? found.account : text);
  const name = text.replace(/^\$/, "").toUpperCase();
  return [...DATA.snapshots, ...DATA.known].filter((a) => a.code.toUpperCase() === name).map(({ code, issuer }) => ({ code, issuer }));
}

function Search() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [several, setSeveral] = useState<Asset[]>([]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage("");
    setSeveral([]);
    if (!text.trim()) return setMessage("Type or paste a coin first.");
    try {
      const assets = await lookUp(text.trim());
      if (assets.length === 1) navigate(`/coin/${assets[0]!.code}-${assets[0]!.issuer}`);
      else if (assets.length) setSeveral(assets);
      else setMessage("No coin found. Paste the coin's full id (CODE:ISSUER), its issuer's address, or an explorer link. Names alone only work for coins we know, because many coins share one.");
    } catch (e) {
      setMessage(messageOf(e));
    }
  };
  return (
    <form className="stack wide" onSubmit={submit}>
      <label htmlFor="coin">Look up a coin</label>
      <div className="search wide">
        <input id="coin" value={text} onChange={(e) => setText(e.target.value)} placeholder="A name, an explorer link or CODE:ISSUER" autoComplete="off" spellCheck={false} />
        <button type="submit" className="button primary">
          Look up
        </button>
      </div>
      <div role="status" className="stack">
        {message && <p>{message}</p>}
        {several.length > 0 && <p>That account issued {several.length} coins:</p>}
      </div>
      {several.length > 0 && (
        <ul className="row">
          {several.map((a) => (
            <li key={assetKey(a)}>
              <Link to={`/coin/${a.code}-${a.issuer}`}>{a.code}</Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function Home() {
  return (
    <div className="stack stack-l">
      <title>Who Got Out</title>
      <div className="stack">
        <h1>See what happened to everyone who bought before you</h1>
        <p>
          We counted {coins.length} recent Stellar coins. {ACCOUNTS.toLocaleString("en")} different accounts paid {formatXlm(paid)} XLM for them, and got{" "}
          <strong>{formatShare(back, paid)}</strong> of it back.
        </p>
      </div>
      <Search />
      <section className="stack wide">
        <h2>The {coins.length} coins</h2>
        <p className="soft">
          Counted from Stellar's public trades up to {asOf}. Each was first sold since 24 November 2026, and one account took in at least 90% of the early money.{" "}
          <Link to="/how#coins">How we chose them</Link>
        </p>
        <p className="soft">Anyone can give a coin any name. A company's name on a coin doesn't mean the company has anything to do with it.</p>
        <div className="table-scroll wide" tabIndex={0} role="region" aria-label="Coins">
          <table className="coins">
            <thead>
              <tr>
                <th scope="col">Coin</th>
                <th scope="col">Buyers</th>
                <th scope="col">XLM paid</th>
                <th scope="col">Buyers got back</th>
              </tr>
            </thead>
            <tbody>
              {coins.map((c) => (
                <tr key={assetKey(c)}>
                  <th scope="row">
                    <Link to={`/coin/${c.code}-${c.issuer}`}>{c.code}</Link>
                  </th>
                  <td>{c.buyers.toLocaleString("en")}</td>
                  <td>{formatXlm(c.totals.paid)}</td>
                  <td>{formatShare(c.totals.back, c.totals.paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
