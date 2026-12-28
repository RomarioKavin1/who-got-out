import { assetKey, formatShare, formatXlm, snapshotTotals } from "@who-got-out/core";
import { Link } from "react-router";
import { DATA } from "../data.ts";
import { Search } from "../sections/Search.tsx";

const coins = DATA.snapshots.map((s) => ({ ...s, totals: snapshotTotals(s) }));
const paid = coins.reduce((n, c) => n + c.totals.paid, 0n);
const back = coins.reduce((n, c) => n + c.totals.back, 0n);
const count = (n: number) => n.toLocaleString("en");

/** Every coin we counted, by name, with how many of its buyers got out. */
export function Coins() {
  return (
    <>
      <title>The coins we counted · Who Got Out</title>
      <h1 className="deal-question">
        {formatXlm(paid)} XLM went into these {coins.length} coins. <span className="back">{formatShare(back, paid)}</span> came back so far.
      </h1>
      <Search />
      <ul className="wall" aria-label="Coins">
        {coins.map((c) => (
          <li key={assetKey(c)}>
            <Link to={`/coin/${c.code}-${c.issuer}`}>{c.code}</Link>{" "}
            <span title={`${count(c.out)} of ${count(c.buyers)} buyers got their money back so far`}>
              <span className="back">{count(c.out)}</span> of {count(c.buyers)}
            </span>
          </li>
        ))}
      </ul>
      <p>
        We picked coins where one account took in almost all the early money. Most coins aren’t like this. Anyone can use any name, so a company’s name doesn’t mean the company is
        involved. <Link to="/how#coins">How we chose them</Link>
      </p>
    </>
  );
}
