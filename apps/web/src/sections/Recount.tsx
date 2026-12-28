import { buildBuyerTree, fetchTrades, fromHex, type Snapshot, tally, toHex } from "@who-got-out/core";
import { messageOf } from "@who-got-out/ui";
import { useState } from "react";
import { loadChain } from "../chain.ts";
import { CONTRACT, testnetContract } from "../data.ts";

/** Counts the coin again from raw trades, in this browser, and compares the result with the contract. */
export function Recount({ coin }: { coin: Snapshot }) {
  const [said, setSaid] = useState<string>();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { VoicesClient } = await loadChain();
      const [{ trades }, list] = await Promise.all([
        fetchTrades(coin, { range: coin.range, onPage: (n) => setSaid(`Counting… ${n.toLocaleString("en")} trades`) }),
        new VoicesClient(CONTRACT).summary(fromHex(coin.entry)),
      ]);
      const { buyers } = tally(trades);
      const same = list && toHex(buildBuyerTree(coin, coin.range, buyers).root) === list.buyerRoot;
      const counted = `You counted ${trades.length.toLocaleString("en")} trades and ${buyers.length.toLocaleString("en")} buyers.`;
      setSaid(`${counted} ${same ? "The list on the contract matches." : list ? "The list on the contract is different." : "This list isn’t on the contract."}`);
    } catch (e) {
      setSaid(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="button" onClick={run} disabled={busy}>
        Check it on-chain
      </button>
      {said && (
        <p role="status" className="see-check">
          {said} <a href={testnetContract()} target="_blank" rel="noreferrer">The contract</a>
        </p>
      )}
    </>
  );
}
