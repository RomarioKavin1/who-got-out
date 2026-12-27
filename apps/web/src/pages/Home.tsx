import { badgeText, formatShare, formatXlm, snapshotReport, snapshotTotals } from "@who-got-out/core";
import { BuyerCrowd, useLoad } from "@who-got-out/ui";
import { Link } from "react-router";
import { ACCOUNTS, DATA } from "../data.ts";
import { Search } from "../sections/Search.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** The coin the page opens on: a real one, with a crowd that fits a phone. */
const coin = DATA.snapshots.find((s) => s.code === "GREENLIGHT") ?? DATA.snapshots[0]!;
const totals = DATA.snapshots.map(snapshotTotals);
const paid = totals.reduce((n, t) => n + t.paid, 0n);
const back = totals.reduce((n, t) => n + t.back, 0n);

export function Home() {
  const [buyers] = useLoad(() => DATA.buyers!(coin), []);
  const gotOut = coin.buyers - coin.underTen;
  return (
    <>
      <title>Who Got Out</title>
      <h1 className="hero">
        {coin.buyers.toLocaleString("en")} accounts bought {coin.code}. {gotOut.toLocaleString("en")} got back even a tenth of their money.
      </h1>
      {buyers.state === "ready" ? (
        <BuyerCrowd buyers={buyers.value} code={coin.code} />
      ) : (
        <div className="crowd">
          <canvas aria-hidden />
          {buyers.state === "failed" && <p role="alert">{buyers.message}</p>}
        </div>
      )}
      <p className="reading">
        {coin.code} is a real coin on Stellar, and all of this is public. Some buyers may not have tried to sell.{" "}
        <Link to={`/coin/${coin.code}-${coin.issuer}`}>See the whole story</Link>
      </p>

      <WhoSaidIt />

      <section className="section left stack">
        <h2 className="title">Someone wants you to buy a coin?</h2>
        <p>See who bought it before you, and what they got back.</p>
      </section>
      <div className="section right stack">
        <Search />
        <p>
          Or see <Link to="/coins">the {DATA.snapshots.length} coins we counted</Link>. {ACCOUNTS.toLocaleString("en")} accounts paid {formatXlm(paid)} XLM for them and got{" "}
          {formatShare(back, paid)} of it back.
        </p>
      </div>

      <section className="section left stack">
        <h2 className="title">It comes with you</h2>
        <p>The browser extension puts the answer beside a coin wherever you find it. It reads pages on your own device and never sends their text or address anywhere.</p>
        <p>It isn't in a browser store yet. You load it from this project's code.</p>
      </section>
      <figure className="section right specimen">
        <figcaption className="small">An example message</figcaption>
        <p>
          Has anyone here tried {coin.code}?{" "}
          <span className="badge">
            {coin.code}: {badgeText(snapshotReport(coin, DATA))}
          </span>
        </p>
      </figure>
    </>
  );
}
