import { type Asset, assetKey, type CoinData, findSnapshot } from "@who-got-out/core";
import type { ReactNode } from "react";
import { MoneyAndFacts, Problem, useCoinReport, Voices } from "./CoinReport.tsx";

interface Props {
  asset: Asset;
  /** The page gave only a name, not an issuer. */
  named?: boolean;
  data: CoinData;
  contract: string;
  /** Where the website is. Empty on the website itself. */
  site: string;
  /** The website already has a main heading. */
  heading?: "h1" | "h2";
  /** Goes under the way to ask them, once the coin is known to exist. */
  children?: ReactNode;
}

/** One coin, as shown in the extension's panel and popup, and in the panel on the website's front page. */
export function CoinDetails({ asset, named, data, contract, site, heading: Heading = "h1", children }: Props) {
  const [report, retry] = useCoinReport(asset, data);
  const snapshot = findSnapshot(asset, data);
  return (
    <div className="stack stack-l">
      <div className="stack">
        <Heading className="coin-name">{asset.code}</Heading>
        {named && (
          <p className="notice">
            This page only gives the name {asset.code}, and anyone can use a name. These figures are for the coin issued by <code>{asset.issuer}</code>.
          </p>
        )}
      </div>
      {report.state === "loading" && <p>Reading {asset.code}'s trades from Stellar's public data…</p>}
      {report.state === "failed" && <Problem message={report.message} retry={retry} />}
      {report.state === "ready" && !report.value && <p>This coin doesn't exist on Stellar. The page may have mistyped it, or it's made up.</p>}
      {report.state === "ready" && report.value && (
        <>
          <MoneyAndFacts report={report.value} data={data} site={site}>
            <a className="button primary" href={`${site}/ask?coin=${assetKey(asset).replace(":", "-")}`} target="_blank" rel="noreferrer">
              Ask them to buy it back
            </a>
            {children}
          </MoneyAndFacts>
          {snapshot && <Voices contract={contract} entry={snapshot.entry} />}
          <p>
            <a href={`${site}/coin/${assetKey(asset).replace(":", "-")}`} target="_blank" rel="noreferrer">
              {snapshot ? "Check these figures yourself, or speak as a buyer" : "Open the full page"}
            </a>
          </p>
        </>
      )}
    </div>
  );
}
