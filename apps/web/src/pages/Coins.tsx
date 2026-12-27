import { assetKey, formatShare, formatXlm, snapshotTotals } from "@who-got-out/core";
import { Link } from "react-router";
import { ACCOUNTS, DATA, REPEAT_ACCOUNTS } from "../data.ts";
import { Search } from "../sections/Search.tsx";

const coins = DATA.snapshots.map((s) => ({ ...s, totals: snapshotTotals(s) }));
const paid = coins.reduce((n, c) => n + c.totals.paid, 0n);
const back = coins.reduce((n, c) => n + c.totals.back, 0n);
const asOf = new Date(coins[0]!.until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function Coins() {
  return (
    <>
      <title>The coins we counted · Who Got Out</title>
      <section className="stack coins-search">
        <h1>Look up any coin</h1>
        <Search />
      </section>
      <h2 className="title coins-title">
        {ACCOUNTS.toLocaleString("en")} accounts paid {formatXlm(paid)} XLM for these {coins.length} coins, and got {formatShare(back, paid)} of it back
      </h2>
      <div className="table-scroll wide" tabIndex={0} role="region" aria-label="Coins">
        <table className="coins">
          <thead>
            <tr>
              <th scope="col">Coin</th>
              <th scope="col">Buyers</th>
              <th scope="col" className="paid">XLM paid</th>
              <th scope="col">Got their money back</th>
            </tr>
          </thead>
          <tbody>
            {coins.map((c) => (
              <tr key={assetKey(c)}>
                <th scope="row">
                  <Link to={`/coin/${c.code}-${c.issuer}`}>{c.code}</Link>
                </th>
                <td>{c.buyers.toLocaleString("en")}</td>
                <td className="paid">{formatXlm(c.totals.paid)}</td>
                <td>{c.out.toLocaleString("en")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="coins-intro">
        <p>
          Counted from Stellar's public trades up to {asOf}. Each coin was first sold since 24 November 2026, one account took in at least 90% of the early money, and at most one early buyer had resold. Most coins aren’t like this. A buyer who still holds counts as getting nothing back yet. {REPEAT_ACCOUNTS.toLocaleString("en")} of the accounts bought five or more of these coins, so some may be bots, or belong to sellers.{" "}
          <Link to="/how#coins">How we chose them</Link>
        </p>
        <p>Anyone can give a coin any name. A company's name on a coin doesn't mean the company has anything to do with it.</p>
      </div>
    </>
  );
}
