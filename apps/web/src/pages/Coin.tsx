import { type Asset, type CoinReport, parseAsset, type Snapshot } from "@who-got-out/core";
import { MoneyAndFacts, Problem, useCoinReport, Voices } from "@who-got-out/ui";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { CONTRACT, DATA, mainnetAccount } from "../data.ts";
import { CheckOurselves } from "../sections/CheckOurselves.tsx";
import { Speak } from "../sections/Speak.tsx";

export function Coin() {
  const { id = "" } = useParams();
  const asset = parseAsset(id);
  if (!asset) {
    return (
      <div className="stack">
        <h1>That isn't a Stellar coin</h1>
        <p>A coin's address needs its code and its issuer, and the issuer's address here is incomplete or mistyped.</p>
        <Link to="/coins">Look up another coin</Link>
      </div>
    );
  }
  return <CoinPage key={id} asset={asset} />;
}

function CoinPage({ asset }: { asset: Asset }) {
  const [report, retry] = useCoinReport(asset, DATA);
  return (
    <>
      <title>{`${asset.code} · Who Got Out`}</title>
      <div className="stack coin-head">
        <h1 className="headline">{asset.code}</h1>
        <p className="small">
          Issued by{" "}
          <a href={mainnetAccount(asset.issuer)} target="_blank" rel="noreferrer">
            <code>{asset.issuer}</code>
          </a>
        </p>
      </div>
      {report.state === "loading" && <p>Reading {asset.code}'s trades from Stellar's public data…</p>}
      {report.state === "failed" && <Problem message={report.message} retry={retry} />}
      {report.state === "ready" &&
        (report.value ? <Report report={report.value} /> : <p>This coin doesn't exist on Stellar. The code or the issuer may be mistyped.</p>)}
    </>
  );
}

function Report({ report }: { report: CoinReport }) {
  return (
    <>
      <MoneyAndFacts report={report} data={DATA}>
        <Link to={`/ask?coin=${report.asset.code}-${report.asset.issuer}`} className="button primary coin-ask">
          Ask them to buy it back
        </Link>
      </MoneyAndFacts>
      {report.snapshot ? (
        <Measured snapshot={report.snapshot} />
      ) : (
        report.money.state === "counted" && (
          <p className="reading">Nobody has published {report.asset.code}'s buyer list yet, so its buyers can't speak here.</p>
        )
      )}
    </>
  );
}

function Measured({ snapshot }: { snapshot: Snapshot }) {
  // Someone speaking changes the counts, so read them again.
  const [spoken, setSpoken] = useState(0);
  return (
    <>
      <Voices key={spoken} contract={CONTRACT} entry={snapshot.entry}>
        <p className="small">Voices are on Stellar's test network for now. The money figures are from the real one. <Link to="/try">See how speaking works with a test coin</Link></p>
      </Voices>
      <Speak snapshot={snapshot} onSpoken={() => setSpoken((n) => n + 1)} />
      <CheckOurselves snapshot={snapshot} />
    </>
  );
}
