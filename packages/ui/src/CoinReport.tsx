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

export function MoneyAndFacts({ report }: { report: CoinReport }) {
  const [left] = useLoad((signal) => roundTrip(report.asset, SPEND, signal), [report.asset.code, report.asset.issuer]);
  return (
    <>
      <section className="stack" aria-label="What happened to buyers' money">
        <h2>{moneyHeadline(report)}</h2>
        {/* First, because it's about the reader. If today's prices can't be read, leave it out. */}
        {left.state === "loading" && <p className="soft">Checking what you'd get back today…</p>}
        {left.state === "ready" && <p className="key">{roundTripText(report.asset.code, SPEND, left.value)}</p>}
        {moneyDetails(report).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>
      <section className="stack">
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
    <section className="stack">
      <h3>What verified buyers say</h3>
      {voices.state === "loading" && <p className="soft">Reading the contract…</p>}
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
