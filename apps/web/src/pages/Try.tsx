import { formatXlm, shortAddress, type Statement, STATEMENTS } from "@who-got-out/core";
import type { Cheat, PracticeCoin, Summary, VoicesClient } from "@who-got-out/core/chain";
import { Crowd, messageOf, Problem, VoicesTable } from "@who-got-out/ui";
import { loadChain } from "../chain.ts";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { CONTRACT, PROVING_FILES, testnetContract } from "../data.ts";
import type { LogLine } from "../deals.ts";
import { Log, Tx } from "../sections/Log.tsx";
import { StatementPicker } from "../sections/Statement.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** What each cheat really does, since the contract's answer can be the same for two of them. */
const CHEAT_DETAILS: Record<Cheat, string> = {
  stranger: "An account that never bought the coin tries to join.",
  lie: "A real buyer claims a different result from the one in the buyer list.",
  altered: "Someone takes a buyer's proof and attaches another statement to it.",
  twice: "The buyer who just spoke tries again, with another statement.",
};

const CHEAT_LABELS: Record<Cheat, string> = {
  stranger: "Join without having bought",
  lie: "Lie about how much came back",
  altered: "Change what a buyer said",
  twice: "Speak twice",
};

export function Try() {
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [buyer, setBuyer] = useState(1);
  const [statement, setStatement] = useState<Statement>(1);
  const [spoken, setSpoken] = useState<{ hash: string; from: string; ms: number } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cheats, setCheats] = useState<Partial<Record<Cheat, { hash: string; reason: string | null }>>>({});
  const coin = useRef<PracticeCoin>(null);
  const client = useRef<VoicesClient>(null);

  // What was said replaces the form, so take the visitor there.
  const quote = useRef<HTMLHeadingElement>(null);
  useEffect(() => quote.current?.focus(), [spoken]);

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const start = () =>
    run("Making your coin…", async () => {
      setLog([]);
      const report = (line: LogLine) => setLog((l) => [...l, line]);
      const { PracticeCoin, VoicesClient } = await loadChain();
      client.current = new VoicesClient(CONTRACT);
      coin.current = await PracticeCoin.create(client.current, report, PROVING_FILES);
      await coin.current.publishAndJoin(report);
      setReady(true);
    });

  const speak = () =>
    run("Making the proof…", async () => {
      const v = await coin.current!.speak(buyer, statement);
      setSpoken({ hash: v.hash, from: v.from, ms: v.provingMs });
      setSummary(await client.current!.summary(coin.current!.tree.id));
    });

  const cheat = (kind: Cheat) =>
    run(`${CHEAT_LABELS[kind]}…`, async () => {
      const { hash, refusal } = await coin.current!.cheat(kind);
      setCheats((c) => ({ ...c, [kind]: { hash, reason: refusal?.message ?? null } }));
    });

  const buyers = coin.current?.buyers ?? [];
  const you = buyers[buyer];
  const group = buyers.filter((b) => b.underTen === you?.underTen);
  return (
    <>
      <title>Be a buyer · Who Got Out</title>

      {!ready && (
        <div className="split hero">
          <div className="stack stack-l words">
            <h1 className="headline">Buy a coin that goes nowhere. Then say so.</h1>
            <p className="lead">
              We make a new test coin just for you, with one seller and a small crowd of buyers. It costs nothing, and your browser plays every account.
            </p>
            <button type="button" className="button primary" onClick={start} disabled={!!busy}>
              {busy ?? "Start (takes about a minute)"}
            </button>
            <p className="small">
              Every step is a real transaction on Stellar’s test network, through <a href={testnetContract()}>the same contract</a> the real coins use.
            </p>
          </div>
          {log.length > 0 ? (
            <div className="card">
              <Log lines={log} />
            </div>
          ) : (
            <ol className="steps">
              <li>Pick which buyer you are, and see what you got back.</li>
              <li>Say what happened. Everyone sees that a real buyer said it, and not which one.</li>
              <li>Try to cheat: join without buying, lie, or speak twice.</li>
            </ol>
          )}
        </div>
      )}

      {!ready && !busy && <WhoSaidIt />}

      {ready && you && !spoken && (
        <div className="split">
          <div className="crowd">
            <Crowd
              buyers={buyers}
              solid={new Set([you.account])}
              onPick={(b) => !busy && setBuyer(buyers.findIndex((x) => x.account === b.account))}
              label={`${buyers.length} dots, one for each buyer of your test coin. Yours is black.`}
            />
          </div>
          <div className="stack stack-l words">
            <h1>Which one are you?</h1>
            <div className="stack">
              <p className="lead" role="status">
                You paid {formatXlm(you.paid)} XLM and got {you.back ? `${formatXlm(you.back)} XLM` : "nothing"} back.
              </p>
              <button type="button" className="button" onClick={() => setBuyer((buyer + 1) % buyers.length)} disabled={!!busy}>
                Be someone else
              </button>
            </div>
            <StatementPicker value={statement} onChange={setStatement} disabled={!!busy} />
            <button type="button" className="button primary" onClick={speak} disabled={!!busy}>
              {busy ?? "Say it"}
            </button>
          </div>
        </div>
      )}

      {ready && spoken && (
        <>
          <div className="split">
          <div className="stack stack-l words">
            <h1 className="bubble yours bubble-loud" ref={quote} tabIndex={-1}>{STATEMENTS[statement].replace("'", "’")}.</h1>
            <p className="lead">
              {group.length > 1
                ? `You know that was you. To everyone else, it's one of ${group.length} buyers.`
                : "You're the only buyer in your group, so anyone can tell it was you. Hiding takes a crowd."}
            </p>
            <p>
              The contract accepted it. <Tx hash={spoken.hash} />
            </p>
            <p>
              It came from <code>{shortAddress(spoken.from)}</code>, which never bought the coin. All it proves is that the speaker got back{" "}
              {you?.underTen ? "under 10%" : "10% or more"}. Making the proof took {(spoken.ms / 1000).toFixed(1)} seconds in your browser.
            </p>
          </div>
          <div className="card stack stack-l">
            <div className="crowd">
              <Crowd
                buyers={buyers}
                solid={new Set(group.map((b) => b.account))}
                label={`${buyers.length} dots, one for each buyer. ${group.length} are black: any of them could have said it.`}
              />
            </div>
            {summary && <VoicesTable {...summary} />}
          </div>
          </div>

          <section className="section split">
          <div className="stack words">
            <h2 className="title">Now try to cheat</h2>
            <p>Each of these sends a real transaction that breaks a rule. The contract's refusal is recorded on the test network.</p>
          </div>
          <ul className="cheats">
            {(Object.keys(CHEAT_LABELS) as Cheat[]).map((kind) => {
              const result = cheats[kind];
              return (
                <li key={kind} className="stack cheat">
                  <button type="button" className="button" onClick={() => cheat(kind)} disabled={!!busy || !!result}>
                    {CHEAT_LABELS[kind]}
                  </button>
                  <p>{CHEAT_DETAILS[kind]}</p>
                  <p role="status">
                    {result && (
                      <>
                        <strong>{result.reason ? `Refused: ${result.reason}` : "It failed, but not because of the contract's rule."}</strong> <Tx hash={result.hash} />
                      </>
                    )}
                    {busy === `${CHEAT_LABELS[kind]}…` && "Sending…"}
                  </p>
                </li>
              );
            })}
          </ul>
          </section>
          {Object.keys(cheats).length === Object.keys(CHEAT_LABELS).length && (
            <p className="lead reading">
              That's everything: one voice counted, and nothing on the ledger says whose. Next, <Link to="/">look up a real coin</Link> or read <Link to="/how">how it works</Link>.
            </p>
          )}
        </>
      )}
      {error && (
        <div className="reading">
          <Problem message={error} />
        </div>
      )}
      {ready && (
        <details className="section reading">
          <summary>Every transaction that made this coin</summary>
          <Log lines={log} />
        </details>
      )}
    </>
  );
}
