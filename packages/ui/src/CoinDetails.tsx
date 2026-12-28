import { type Asset, assetKey, type CoinData } from "@who-got-out/core";
import type { ReactNode } from "react";
import { CoinCrowd, CoinFacts, Headline, Notices, Problem, useCoinReport, Voices } from "./CoinReport.tsx";
import { RoundTrip } from "./RoundTrip.tsx";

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
  const id = assetKey(asset).replace(":", "-");
  const value = report.state === "ready" ? report.value : undefined;
  return (
    <div className="stack stack-l coin-panel">
      <div className="stack">
        <Heading className="coin-name">{asset.code}</Heading>
        {report.state === "loading" && <p>Counting {asset.code}’s trades…</p>}
        {report.state === "failed" && <Problem message={report.message} retry={retry} />}
        {value === null && <p>This coin doesn’t exist on Stellar. The page may have mistyped it, or it’s made up.</p>}
        {value && <Headline report={value} />}
        {named && (
          <p className="notice">
            The page only gives the name {asset.code}, and anyone can use a name. This is the coin from <code>{asset.issuer}</code>.
          </p>
        )}
        {value && <Notices report={value} />}
      </div>
      {value && (
        <>
          <CoinCrowd report={value} data={data} />
          <a className="button primary wide" href={`${site}/ask?coin=${id}`} target="_blank" rel="noreferrer">
            Ask them to buy it back
          </a>
          <RoundTrip asset={asset} report={value} site={site} />
          {children}
          <details className="wide">
            <summary>More about {asset.code}</summary>
            <div className="stack stack-l">
              <CoinFacts report={value} />
              {value.snapshot && <Voices contract={contract} entry={value.snapshot.entry} />}
              <a href={`${site}/coin/${id}`} target="_blank" rel="noreferrer">
                {value.snapshot ? "Check it on-chain, or speak as a buyer" : "Open the full page"}
              </a>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
