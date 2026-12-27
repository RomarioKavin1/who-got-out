import { GREENLIGHT } from "../data.ts";
import { AskForm } from "./AskForm.tsx";

/** What to say back to whoever told you to buy. It works right here. */
export function ReplyTo() {
  return (
    <section className="section split" id="ask">
      <div className="stack stack-l words">
        <h2 className="title">If they mean it, they can lock the money.</h2>
        <p className="lead">Name a price. They put it in a contract that neither of you controls. If you want out, you sell them the coin and it’s yours, even if the coin gets frozen.</p>
      </div>
      <AskForm real={GREENLIGHT} heading="p" />
    </section>
  );
}
