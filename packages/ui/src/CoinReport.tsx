import {
  type Asset,
  type CoinData,
  type CoinReport,
  facts,
  findSnapshot,
  fromHex,
  liveReport,
  moneyDetails,
  moneyHeadline,
  roundTrip,
  roundTripText,
  snapshotReport,
  STATEMENT_IDS,
  STATEMENTS,
} from "@who-got-out/core";
import type { Group, Summary } from "@who-got-out/core/chain";
import type { ReactNode } from "react";
import { BuyerCrowd } from "./Crowd.tsx";
import { useLoad } from "./hooks.ts";

/** The coin's report: ours at once if we've measured it, otherwise counted now from public data. */
export function useCoinReport(asset: Asset, data: CoinData) {
  const snapshot = findSnapshot(asset, data);
  return useLoad<CoinReport | null>(
    async (signal) => (snapshot ? snapshotReport(snapshot, data) : liveReport(asset, data, signal)),
    [asset.code, asset.issuer],
  );
}

export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="stack" role="alert">
      <p>{message}</p>
      {retry && (
        <button type="button" className="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

const SPEND = "500";

/** Everyone who bought, from the report if it was counted just now, otherwise from our saved list. */
function CoinCrowd({ report, data }: { report: CoinReport; data: CoinData }) {
  const { asset, money, snapshot } = report;
  const counted = money.state === "counted" ? money.buyers : undefined;
  const [buyers] = useLoad(async () => counted ?? (snapshot && (await data.buyers?.(snapshot))) ?? null, [asset.code, asset.issuer]);
  // Holds the space while loading. Without the list the words still say it all.
  if (buyers.state === "loading") return money.state === "counted" ? <div className="crowd"><canvas aria-hidden /></div> : null;
  return buyers.state === "ready" && buyers.value ? <BuyerCrowd buyers={buyers.value} code={asset.code} /> : null;
}

export function MoneyAndFacts({ report, data }: { report: CoinReport; data: CoinData }) {
  const [left] = useLoad((signal) => roundTrip(report.asset, SPEND, signal), [report.asset.code, report.asset.issuer]);
  return (
    <>
      <h2 className="coin-headline">{moneyHeadline(report)}</h2>
      <CoinCrowd report={report} data={data} />
      <section className="stack coin-money" aria-label="What happened to buyers' money">
        {/* First, because it's about the reader. If today's prices can't be read, leave it out. */}
        {left.state === "loading" && <p>Checking what you'd get back today…</p>}
        {left.state === "ready" && <p className="lead">{roundTripText(report.asset.code, SPEND, left.value)}</p>}
        {moneyDetails(report).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>
      <section className="stack coin-facts">
        <h3>About this coin</h3>
        <ul className="facts">
          {facts(report).map((f) => (
            <li key={f.text} className={f.notice ? "notice" : undefined}>
              {f.text}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** What verified buyers said, by how much of their money came back. */
export function VoicesTable({ underTen, tenOrMore }: Pick<Summary, "underTen" | "tenOrMore">) {
  const joined = (g: Group) => `${g.members} joined`;
  return (
    <table className="voices">
      <caption className="sr-only">What verified buyers said, by how much of their money came back</caption>
      <thead>
        <tr>
          <th scope="col">Buyers who got back…</th>
          <th scope="col">
            under 10%
            <br />
            {joined(underTen)}
          </th>
          <th scope="col">
            10% or more
            <br />
            {joined(tenOrMore)}
          </th>
        </tr>
      </thead>
      <tbody>
        {STATEMENT_IDS.map((s) => (
          <tr key={s}>
            <th scope="row">“{STATEMENTS[s]}”</th>
            <td>{underTen.voices[s - 1]}</td>
            <td>{tenOrMore.voices[s - 1]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function useVoices(contract: string, entry: string) {
  return useLoad(async () => {
    // Reading needs no proofs, and the proof code can't run on an extension's pages anyway.
    const { VoicesClient } = await import("@who-got-out/core/chain/client");
    return new VoicesClient(contract).summary(fromHex(entry));
  }, [contract, entry]);
}

/** The voices section for a coin whose buyer list is published. `children` is what comes after it. */
export function Voices({ contract, entry, children }: { contract: string; entry: string; children?: ReactNode }) {
  const [voices, retry] = useVoices(contract, entry);
  const total = (s: Summary) => [...s.underTen.voices, ...s.tenOrMore.voices].reduce((a, b) => a + b, 0);
  return (
    <section className="stack coin-voices">
      <h3>What verified buyers say</h3>
      {voices.state === "loading" && <p>Reading the contract…</p>}
      {voices.state === "failed" && <Problem message={voices.message} retry={retry} />}
      {voices.state === "ready" &&
        (voices.value && total(voices.value) > 0 ? (
          <VoicesTable {...voices.value} />
        ) : (
          <p>Nobody has spoken yet. This part is still being tried out on Stellar's test network, so silence here says nothing good or bad about the coin.</p>
        ))}
      {children}
    </section>
  );
}
