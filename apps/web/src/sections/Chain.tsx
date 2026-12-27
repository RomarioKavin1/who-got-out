import { useEffect, useRef } from "react";
import { testnetTx } from "../data.ts";
import type { LogLine } from "../deals.ts";

/** Every real transaction so far, as a block you can open. */
export function Chain({ lines, busy }: { lines: readonly LogLine[]; busy?: string | null }) {
  const end = useRef<HTMLOListElement>(null);
  const sent = lines.filter((l) => l.hash);
  useEffect(() => {
    const el = end.current;
    if (el) el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
  }, [sent.length, busy]);
  if (!sent.length && !busy) return null;
  return (
    <div className="chain">
      {sent.length > 0 && <p>
        {sent.length} real {sent.length === 1 ? "transaction" : "transactions"} on Stellar’s test network
      </p>}
      <ol ref={end} tabIndex={0} aria-label="Transactions" aria-live="polite">
        {sent.map((l) => (
          <li key={l.hash}>
            <a href={testnetTx(l.hash!)} target="_blank" rel="noreferrer">
              <span>{l.text}</span>
              <code>{l.hash!.slice(0, 8)}</code>
              <span className="sr-only"> on the test network’s explorer</span>
            </a>
          </li>
        ))}
        {busy && (
          <li className="chain-next">
            <span>{busy}</span>
          </li>
        )}
      </ol>
    </div>
  );
}
