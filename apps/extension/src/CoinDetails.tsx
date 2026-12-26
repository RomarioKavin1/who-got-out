import { type Asset, assetKey, findSnapshot } from "@who-got-out/core";
import { MoneyAndFacts, Problem, useCoinReport, Voices } from "@who-got-out/ui";
import { SITE } from "./config.ts";
import { CONTRACT, DATA } from "./data.ts";

/** One coin, as shown in the panel and the popup. `named`: the page gave only a name, not an issuer. */
export function CoinDetails({ asset, named }: { asset: Asset; named?: boolean }) {
  const [report, retry] = useCoinReport(asset, DATA);
  const snapshot = findSnapshot(asset, DATA);
  return (
    <div className="stack stack-l">
      <div className="stack">
        <h1>{asset.code}</h1>
        {named && (
          <p className="notice">
            This page only gives the name {asset.code}, and anyone can use a name. These figures are for the coin issued by <code>{asset.issuer}</code>.
          </p>
        )}
      </div>
      {report.state === "loading" && <p className="soft">Reading {asset.code}'s trades from Stellar's public data…</p>}
      {report.state === "failed" && <Problem message={report.message} retry={retry} />}
      {report.state === "ready" && !report.value && <p>This coin doesn't exist on Stellar. The page may have mistyped it, or it's made up.</p>}
      {report.state === "ready" && report.value && (
        <>
          <MoneyAndFacts report={report.value} />
          {snapshot && <Voices contract={CONTRACT} entry={snapshot.entry} />}
          <p>
            <a href={`${SITE}/coin/${assetKey(asset).replace(":", "-")}`} target="_blank" rel="noreferrer">
              {snapshot ? "Check these figures yourself, or speak as a buyer" : "Open the full page"}
            </a>
          </p>
        </>
      )}
    </div>
  );
}
