import { formatShare, formatXlm, type Statement, STATEMENTS } from "@who-got-out/core";
import type { Cheat, PracticeCoin, Summary, VoicesClient } from "@who-got-out/core/chain";
import { messageOf, Problem, VoicesTable } from "@who-got-out/ui";
import { loadChain } from "../chain.ts";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { CONTRACT, PROVING_FILES, testnetContract, testnetTx } from "../data.ts";
import { StatementPicker } from "../sections/Statement.tsx";

interface LogLine {
  text: string;
  hash?: string;
}

const Tx = ({ hash }: { hash: string }) => (
  <a href={testnetTx(hash)} target="_blank" rel="noreferrer">
    see it<span className="sr-only"> on the test network's explorer</span>
  </a>
);

/** What each cheat really does, since the contract's answer can be the same for two of them. */
const CHEAT_DETAILS: Record<Cheat, string> = {
  stranger: "An account that never bought the coin tries to join.",
  lie: "A real buyer claims a different result from the one in the buyer list.",
  altered: "Someone takes a buyer's proof and attaches another statement to it.",
  twice: "The buyer who just spoke tries again, from another account.",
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
  const [buyer, setBuyer] = useState(0);
  const [statement, setStatement] = useState<Statement>(1);
  const [spoken, setSpoken] = useState<{ hash: string; from: string; ms: number; buyer: number } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cheats, setCheats] = useState<Partial<Record<Cheat, { hash: string; reason: string | null }>>>({});
  const coin = useRef<PracticeCoin>(null);
  const client = useRef<VoicesClient>(null);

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
      setSpoken({ hash: v.hash, from: v.from, ms: v.provingMs, buyer });
      setSummary(await client.current!.summary(coin.current!.tree.id));
    });

  const cheat = (kind: Cheat) =>
    run(`${CHEAT_LABELS[kind]}…`, async () => {
      const { hash, refusal } = await coin.current!.cheat(kind);
      setCheats((c) => ({ ...c, [kind]: { hash, reason: refusal?.message ?? null } }));
    });

  const f = coin.current?.figures;
  return (
    <div className="stack stack-l">
      <title>Try it on testnet · Who Got Out</title>
      <div className="stack">
        <h1>Be a buyer with something to say</h1>
        <p>
          This makes a new test coin just for you, with one seller and five buyers. Everything is a real transaction on Stellar's test network, run by{" "}
          <a href={testnetContract}>the same contract</a> the real coins use. Your browser plays every account, and it costs nothing.
        </p>
      </div>

      <section className="stack">
        <h2>1. A coin is sold, and its buyers join</h2>
        {!ready && (
          <button type="button" className="button primary" onClick={start} disabled={!!busy}>
            {busy ?? "Start (takes about a minute)"}
          </button>
        )}
        {log.length > 0 && (
          <ol className="log" aria-live="polite">
            {log.map((l) => (
              <li key={l.text}>
                {l.text} {l.hash && <Tx hash={l.hash} />}
              </li>
            ))}
          </ol>
        )}
        {ready && f && (
          <p>
            Counted from those trades: {f.buyers.length} bought, {formatXlm(f.paid)} XLM paid, {formatShare(f.back, f.paid)} came back.
          </p>
        )}
      </section>

      {!ready && (
        <section className="stack soft">
          <h2>2. One buyer speaks</h2>
          <p>You pick a buyer and what they say. The contract checks that a real buyer said it, and can't tell which.</p>
        </section>
      )}
      {!ready && (
        <section className="stack soft">
          <h2>3. Now try to cheat</h2>
          <p>Four ways to break the rules, and the contract's answer to each.</p>
        </section>
      )}
      {ready && (
        <section className="stack">
          <h2>2. One buyer speaks</h2>
          {spoken ? (
            <>
              <p>
                Buyer {spoken.buyer + 1} said “{STATEMENTS[statement]}”, and the contract accepted it. <Tx hash={spoken.hash} />
              </p>
              <p>
                Only this page knows it was buyer {spoken.buyer + 1}. The transaction came from <code>{spoken.from}</code>, which never bought the coin, and all it proves is
                which group the speaker is in. Making the proof took {(spoken.ms / 1000).toFixed(1)} seconds in your browser.
              </p>
              {summary && <VoicesTable {...summary} />}
            </>
          ) : (
            <>
              <fieldset disabled={!!busy}>
                <legend>Who are you?</legend>
                <div className="choices">
                  {coin.current!.buyers.map((b, i) => (
                    <label key={b.account}>
                      <input type="radio" name="buyer" checked={buyer === i} onChange={() => setBuyer(i)} />
                      Buyer {i + 1}: paid {formatXlm(b.paid)} XLM, got {formatXlm(b.back)} back
                    </label>
                  ))}
                </div>
              </fieldset>
              <StatementPicker value={statement} onChange={setStatement} disabled={!!busy} />
              <button type="button" className="button primary" onClick={speak} disabled={!!busy}>
                {busy ?? "Speak"}
              </button>
            </>
          )}
        </section>
      )}

      {spoken && (
        <section className="stack">
          <h2>3. Now try to cheat</h2>
          <p>Each button sends a real transaction that breaks a rule. The contract's refusal is recorded on the test network.</p>
          <ul className="log wide">
            {(Object.keys(CHEAT_LABELS) as Cheat[]).map((kind) => {
              const result = cheats[kind];
              return (
                <li key={kind} className="stack">
                  <p>{CHEAT_DETAILS[kind]}</p>
                  <button type="button" className="button" onClick={() => cheat(kind)} disabled={!!busy || !!result}>
                    {CHEAT_LABELS[kind]}
                  </button>
                  <span role="status">
                    {result && (
                      <>
                        {result.reason ? `Refused: ${result.reason}` : "It failed, but not because of the contract's rule."} <Tx hash={result.hash} />
                      </>
                    )}
                    {busy === `${CHEAT_LABELS[kind]}…` && "Sending…"}
                  </span>
                </li>
              );
            })}
          </ul>
          {Object.keys(cheats).length === Object.keys(CHEAT_LABELS).length && (
            <p>
              That's everything: one voice counted, and nobody can tell from the ledger whose it was. Next, <Link to="/">look up a real coin</Link> or read{" "}
              <Link to="/how">how it works</Link>.
            </p>
          )}
        </section>
      )}
      {error && <Problem message={error} />}
    </div>
  );
}
