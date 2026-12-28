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

/** The answer in one line, with whoever got out in violet. */
export function Headline({ report }: { report: CoinReport }) {
  const text = moneyHeadline(report);
  const out = report.money.state === "counted" ? /^[\d,]+/.exec(text)![0] : "";
  return (
    <h2 className="coin-headline">
      {out && <span className="back">{out}</span>}
      {text.slice(out.length)}
    </h2>
  );
}

/** Everyone who bought, from the report if it was counted just now, otherwise from our saved list. */
export function CoinCrowd({ report, data, children }: { report: CoinReport; data: CoinData; children?: ReactNode }) {
  const { asset, money, snapshot } = report;
  const counted = money.state === "counted" ? money.buyers : undefined;
  const [buyers] = useLoad(async () => counted ?? (snapshot && (await data.buyers?.(snapshot))) ?? null, [asset.code, asset.issuer]);
  // Holds the space while loading. Without the list the words still say it all.
  if (buyers.state === "loading" && money.state === "counted") return <div className="see-crowd" />;
  if (buyers.state === "ready" && buyers.value?.length) {
    return (
      <BuyerCrowd buyers={buyers.value} asset={asset}>
        {children}
      </BuyerCrowd>
    );
  }
  return children ? <div className="see-foot">{children}</div> : null;
}

/** What a buyer would want to notice before paying. */
export const Notices = ({ report }: { report: CoinReport }) =>
  facts(report)
    .filter((f) => f.notice)
    .map((f) => (
      <p key={f.text} className="notice">
        {f.text}
      </p>
    ));

/** Everything else we know. */
export const CoinFacts = ({ report }: { report: CoinReport }) => (
  <ul className="facts">
    {[...moneyDetails(report), ...facts(report).flatMap((f) => (f.notice ? [] : [f.text]))].map((text) => (
      <li key={text}>{text}</li>
    ))}
  </ul>
);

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
          <p>Nobody has spoken yet. This part is new and on Stellar’s test network, so silence says nothing good or bad about the coin.</p>
        ))}
      {children}
    </section>
  );
}
