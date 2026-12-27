import { buildBuyerTree, fetchTrades, formatXlm, fromHex, type Snapshot, tally, toHex } from "@who-got-out/core";
import { messageOf, Problem } from "@who-got-out/ui";
import { loadChain } from "../chain.ts";
import { useState } from "react";
import { CONTRACT, testnetContract } from "../data.ts";

type Check =
  | { state: "idle" }
  | { state: "running"; trades: number }
  | { state: "done"; buyers: number; paid: bigint; back: bigint; root: string; onChain: string | null }
  | { state: "failed"; message: string };

/** Rebuilds the buyer list from raw trades in the visitor's browser and compares it with the contract. */
export function CheckOurselves({ snapshot: s }: { snapshot: Snapshot }) {
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const run = async () => {
    setCheck({ state: "running", trades: 0 });
    try {
      const { VoicesClient } = await loadChain();
      const [{ trades }, published] = await Promise.all([
        fetchTrades(s, { range: s.range, onPage: (n) => setCheck({ state: "running", trades: n }) }),
        new VoicesClient(CONTRACT).summary(fromHex(s.entry)),
      ]);
      const f = tally(trades);
      const root = toHex(buildBuyerTree(s, s.range, f.buyers).root);
      setCheck({ state: "done", buyers: f.buyers.length, paid: f.paid, back: f.back, root, onChain: published?.buyerRoot ?? null });
    } catch (e) {
      setCheck({ state: "failed", message: messageOf(e) });
    }
  };
  return (
    <section className="stack coin-check">
      <h3>Don't take our word for it</h3>
      <p>
        Your browser can count {s.code}'s {s.trades.toLocaleString("en")} trades for XLM itself, straight from Stellar's public data, and compare the result with the buyer
        list in <a href={testnetContract()}>the contract</a>. It takes a few seconds.
      </p>
      {check.state !== "failed" && (
        <button type="button" className="button" onClick={run} disabled={check.state === "running"}>
          {check.state === "running" ? `Counting… ${check.trades.toLocaleString("en")} trades` : check.state === "done" ? "Check again" : "Check it myself"}
        </button>
      )}
      <div role="status" className="stack">
        {check.state === "done" && (
          <>
            <p>
              Your browser counted {check.buyers.toLocaleString("en")} buyers who paid {formatXlm(check.paid)} XLM and got {formatXlm(check.back)} XLM back.
            </p>
            <p>
              {check.onChain === null
                ? "This list isn't on the contract, so there's nothing to compare it with."
                : check.root === check.onChain
                  ? "It matches the list in the contract exactly. The fingerprint of both is:"
                  : "It does not match the list in the contract. Yours is:"}
            </p>
            {check.onChain !== null && <code>{check.root}</code>}
          </>
        )}
      </div>
      {check.state === "failed" && <Problem message={check.message} retry={run} />}
    </section>
  );
}
