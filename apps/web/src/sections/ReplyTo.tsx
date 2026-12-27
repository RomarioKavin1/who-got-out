import type { Asset } from "@who-got-out/core";
import { Link } from "react-router";
import { AskForm } from "./AskForm.tsx";

/** What to say back to whoever told you to buy. It works right here. */
export function ReplyTo({ coin }: { coin: Asset }) {
  return (
    <section className="section split" id="ask">
      <div className="stack stack-l words">
        <h2 className="title">If they mean it, they can lock the money.</h2>
        <p className="lead">Name a price. They put it in a contract that neither of you controls. If you want out, you sell them the coin and the money is yours, even if the issuer freezes the coin.</p>
        <p>
          Already bought? <Link to="/try">Say what happened, without showing who you are</Link>.
        </p>
      </div>
      <AskForm real={coin} heading="p" />
    </section>
  );
}
