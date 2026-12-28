import { formatXlm, shortAddress, type Statement, STATEMENTS } from "@who-got-out/core";
import type { Cheat, PracticeCoin, VoicesClient } from "@who-got-out/core/chain";
import { messageOf, People, Problem } from "@who-got-out/ui";
import { loadChain } from "../chain.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { CONTRACT, PROVING_FILES } from "../data.ts";
import type { LogLine } from "../deals.ts";
import { Chain } from "../sections/Chain.tsx";
import { StatementPicker } from "../sections/Statement.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** What each cheat does, since the contract's answer can be the same for two of them. */
const CHEAT_DETAILS: Record<Cheat, string> = {
  stranger: "An account that never bought tries to join.",
  lie: "A buyer claims a different result from the real one.",
  altered: "Someone puts other words on a buyer’s proof.",
  twice: "The buyer who just spoke tries again.",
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
  const [spoken, setSpoken] = useState<{ from: string; ms: number } | null>(null);
  const [cheats, setCheats] = useState<Partial<Record<Cheat, string>>>({});
  const coin = useRef<PracticeCoin>(null);
  const client = useRef<VoicesClient>(null);

  // What was said replaces the form, so take the visitor there.
  const quote = useRef<HTMLHeadingElement>(null);
  useEffect(() => quote.current?.focus(), [spoken]);

  const report = (line: LogLine) => setLog((l) => [...l, line]);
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
      const { PracticeCoin, VoicesClient } = await loadChain();
      client.current = new VoicesClient(CONTRACT);
      coin.current = await PracticeCoin.create(client.current, report, PROVING_FILES);
      await coin.current.publishAndJoin(report);
      setReady(true);
    });

  const speak = () =>
    run("Making the proof…", async () => {
      const v = await coin.current!.speak(buyer, statement);
      report({ text: `Someone said “${STATEMENTS[statement]}”`, hash: v.hash });
      setSpoken({ from: v.from, ms: v.provingMs });
    });

  const cheat = (kind: Cheat) =>
    run(`${CHEAT_LABELS[kind]}…`, async () => {
      const { hash, refusal } = await coin.current!.cheat(kind);
      const said = refusal ? `Refused: ${refusal.message}` : "It failed, but not because of the contract’s rule.";
      report({ text: `${CHEAT_LABELS[kind]}: ${refusal ? "refused" : "failed"}`, hash });
      setCheats((c) => ({ ...c, [kind]: said }));
    });

  const buyers = useMemo(() => (ready ? coin.current!.buyers : []), [ready]);
  const you = buyers[buyer];
  const group = useMemo(() => new Set(buyers.filter((b) => b.underTen === you?.underTen).map((b) => b.account)), [buyers, you]);
  const self = useMemo(() => new Set(you && [you.account]), [you]);
  const blocks = <Chain lines={log} busy={busy} />;
  const problem = error && <Problem message={error} />;
  return (
    <>
      <title>Be a buyer · Who Got Out</title>

      {!ready && (
        <section className="band band-yours">
          <h1 className="deal-question">Buy a coin that goes nowhere. Then say so.</h1>
          <div className="deal-next">
            <button type="button" className="button primary" onClick={start} disabled={!!busy}>
              {busy ?? "Start"}
            </button>
            <p>We make a real test coin just for you. About a minute, no wallet.</p>
          </div>
          {problem}
          {blocks}
        </section>
      )}

      {!ready && !busy && <WhoSaidIt />}

      {you && !spoken && (
        <section className="band">
          <h1 className="deal-question">Which one are you?</h1>
          <div className="try-crowd">
            <People
              buyers={buyers}
              suspects={self}
              onPick={(b) => !busy && setBuyer(buyers.findIndex((x) => x.account === b.account))}
              label={`${buyers.length} people, one for each buyer of your test coin. You’re the violet one.`}
            />
          </div>
          <div className="see-foot">
            <p role="status">
              You paid {formatXlm(you.paid)} XLM and got {you.back ? `${formatXlm(you.back)} XLM` : "nothing"} back.
            </p>
            <button type="button" className="button" onClick={() => setBuyer((buyer + 1) % buyers.length)} disabled={!!busy}>
              Be someone else
            </button>
          </div>
          <StatementPicker value={statement} onChange={setStatement} disabled={!!busy} />
          <div className="deal-next">
            <button type="button" className="button primary" onClick={speak} disabled={!!busy}>
              {busy ?? "Say it"}
            </button>
            <p>Your browser makes the proof.</p>
          </div>
          {problem}
          {blocks}
        </section>
      )}

      {you && spoken && (
        <>
          <section className="band">
            <h1 className="deal-question" ref={quote} tabIndex={-1}>
              “{STATEMENTS[statement].replace("'", "’")}.”{" "}
              <span className="back">{group.size > 1 ? `One of these ${group.size} said it.` : "Only one buyer could have said it."}</span>
            </h1>
            <div className="try-crowd">
              <People buyers={buyers} suspects={group} label={`${buyers.length} people, one for each buyer. ${group.size} are violet: any of them could have said it.`} />
            </div>
            <p className="lead">
              {group.size > 1 ? "You know it was you. The ledger doesn’t say so." : "You’re alone in your group, so anyone can tell it was you. Hiding takes a crowd."}
            </p>
            <p>
              The contract accepted it from <code>{shortAddress(spoken.from)}</code>, which never bought the coin. The proof took {(spoken.ms / 1000).toFixed(1)} seconds in your browser.
            </p>
          </section>
          <section className="band band-ink">
            <h2 className="deal-question">Now try to cheat.</h2>
            <ul className="cheats">
              {(Object.keys(CHEAT_LABELS) as Cheat[]).map((kind) => (
                <li key={kind}>
                  <button type="button" className="button" onClick={() => cheat(kind)} disabled={!!busy || !!cheats[kind]}>
                    {CHEAT_LABELS[kind]}
                  </button>
                  <p role="status">{cheats[kind] ? <strong>{cheats[kind]}</strong> : busy === `${CHEAT_LABELS[kind]}…` ? "Sending…" : CHEAT_DETAILS[kind]}</p>
                </li>
              ))}
            </ul>
            {problem}
            {blocks}
            {Object.keys(cheats).length === Object.keys(CHEAT_LABELS).length && (
              <p className="lead">
                One voice counted, and four cheats refused. Now <Link to="/">look up a real coin</Link>.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
