import type { Asset } from "@who-got-out/core";
import { Link, useSearchParams } from "react-router";
import { DealPage } from "../pages/Deal.tsx";
import { AskForm } from "./AskForm.tsx";

/** The whole deal, on the front page: ask, lock, buy, hand over, sell. */
export function ReplyTo({ coin }: { coin: Asset }) {
  // In the address, so reloading the page carries on with the same deal.
  const [params, setParams] = useSearchParams();
  const id = Number(params.get("deal")) || undefined;
  const setId = (deal?: number) => setParams(deal ? { deal: `${deal}` } : {}, { replace: true, preventScrollReset: true });
  return (
    <section className="band band-yours" id="ask">
      {id === undefined ? (
        <AskForm real={coin} heading="h2" onAsked={setId} />
      ) : (
        <>
          <DealPage key={id} id={id} embedded />
          <p>
            <button type="button" className="link" onClick={() => setId(undefined)}>
              Ask something else
            </button>
            {" or "}
            <Link to="/how#buyback">see what can still go wrong</Link>
          </p>
        </>
      )}
    </section>
  );
}
