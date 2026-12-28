import { type Asset, type Buyer, formatXlm, gotOut, shortAddress } from "@who-got-out/core";
import { type ReactNode, useMemo, useState } from "react";
import { ExitNow } from "./Exit.tsx";
import { People } from "./People.tsx";

const count = (n: number) => n.toLocaleString("en");

/** Everyone who bought a coin, and what happened to whoever you pick. `children` is what to do about it. */
export function BuyerCrowd({ buyers, asset, children }: { buyers: readonly Buyer[]; asset: Asset; children?: ReactNode }) {
  const [last, setLast] = useState<Buyer>();
  const byPaid = useMemo(() => [...buyers].sort((a, b) => (a.paid < b.paid ? 1 : a.paid > b.paid ? -1 : 0)), [buyers]);
  // Another coin's crowd may have taken this one's place.
  const at = last ? byPaid.indexOf(last) : -1;
  const picked = byPaid[at];
  const none = buyers.filter((b) => !b.back).length;
  const label = `${buyers.length} people, one for each account that bought ${asset.code}. ${buyers.filter(gotOut).length} got their money back and stand apart.`;
  return (
    <>
      <div className="see-crowd">
        <People buyers={buyers} picked={picked?.account} onPick={setLast} label={label} />
      </div>
      <div className="see-foot">
        <div className="see-who">
          <p role="status">
            {picked
              ? `${shortAddress(picked.account)} paid ${formatXlm(picked.paid)} XLM. Got ${picked.back ? `${formatXlm(picked.back)} XLM` : "nothing"} back so far.`
              : `${none ? `${count(none)} haven’t sold yet. ` : ""}Tap anyone.`}
          </p>
          {picked && <ExitNow asset={asset} account={picked.account} />}
          <button type="button" className="link" onClick={() => setLast(byPaid[(at + 1) % byPaid.length])}>
            {picked ? "Next buyer" : "Meet whoever paid most"}
          </button>
        </div>
        {children}
      </div>
    </>
  );
}
