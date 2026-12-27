import { testnetTx } from "../data.ts";
import type { LogLine } from "../deals.ts";

export const Tx = ({ hash }: { hash: string }) => (
  <a href={testnetTx(hash)} target="_blank" rel="noreferrer">
    see it<span className="sr-only"> on the test network's explorer</span>
  </a>
);

/** What has happened so far, with a link to each transaction. */
export const Log = ({ lines }: { lines: readonly LogLine[] }) => (
  <ol className="log reading" aria-live="polite">
    {lines.map((l) => (
      <li key={l.hash ?? l.text}>
        {l.text} {l.hash && <Tx hash={l.hash} />}
      </li>
    ))}
  </ol>
);
