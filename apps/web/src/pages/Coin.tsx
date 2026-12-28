import { type Asset, type CoinReport, parseAsset } from "@who-got-out/core";
import { CoinCrowd, CoinFacts, Headline, Notices, Problem, RoundTrip, useCoinReport, Voices } from "@who-got-out/ui";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { CONTRACT, DATA, mainnetAccount } from "../data.ts";
import { Recount } from "../sections/Recount.tsx";
import { Speak } from "../sections/Speak.tsx";

export function Coin() {
  const { id = "" } = useParams();
  const asset = parseAsset(id);
  if (!asset) {
    return (
      <div className="stack stack-l">
        <h1 className="deal-question">That isn't a Stellar coin</h1>
        <p>The issuer’s address is incomplete or mistyped.</p>
        <Link to="/coins" className="button primary">
          Look up another coin
        </Link>
      </div>
    );
  }
  return <CoinPage key={id} asset={asset} />;
}

function CoinPage({ asset }: { asset: Asset }) {
  const [report, retry] = useCoinReport(asset, DATA);
  const value = report.state === "ready" ? report.value : undefined;
  return (
    <>
      <title>{`${asset.code} · Who Got Out`}</title>
      <section className="see">
        <div className="coin-top">
          <h1>{asset.code}</h1>
          {report.state === "loading" && <p className="lead">Counting its trades…</p>}
          {value && <Headline report={value} />}
        </div>
        {report.state === "failed" && <Problem message={report.message} retry={retry} />}
        {value === null && <p className="lead">This coin doesn’t exist on Stellar. The code or the issuer may be mistyped.</p>}
        {value && (
          <>
            <Notices report={value} />
            <CoinCrowd report={value} data={DATA}>
              {value.snapshot && <Recount coin={value.snapshot} />}
              <Link to={`/ask?coin=${asset.code}-${asset.issuer}`} className="button primary">
                Ask them to buy it back
              </Link>
            </CoinCrowd>
          </>
        )}
      </section>
      {value && <Rest report={value} />}
    </>
  );
}

function Rest({ report }: { report: CoinReport }) {
  const { asset, snapshot, money } = report;
  // Someone speaking changes the counts, so read them again.
  const [spoken, setSpoken] = useState(0);
  return (
    <>
      <section className="band band-ink">
        <RoundTrip asset={asset} report={report} />
      </section>
      <section className="band">
        {snapshot ? (
          <div className="speak">
            <Speak snapshot={snapshot} onSpoken={() => setSpoken((n) => n + 1)} />
            <div className="stack stack-l">
              <Voices key={spoken} contract={CONTRACT} entry={snapshot.entry} />
              <Link to="/try">See how it works with a test coin</Link>
            </div>
          </div>
        ) : (
          money.state === "counted" && <p className="lead">Nobody has published {asset.code}’s buyer list yet, so its buyers can’t speak here.</p>
        )}
        <details>
          <summary>More about {asset.code}</summary>
          <div className="stack">
            <CoinFacts report={report} />
            <p>
              Issued by{" "}
              <a href={mainnetAccount(asset.issuer)} target="_blank" rel="noreferrer">
                <code>{asset.issuer}</code>
              </a>
            </p>
          </div>
        </details>
      </section>
    </>
  );
}
