import { Link } from "react-router";
import { DATA } from "../data.ts";
import { Stake } from "./Stake.tsx";

const coin = DATA.snapshots.find((s) => s.code === "GREENLIGHT") ?? DATA.snapshots[0]!;

/** What to say back to whoever told you to buy. */
export function Reply() {
  return (
    <section className="page-grid section">
      <p className="reply-from">So send this back</p>
      <h2 className="quote reply">Would you buy it back from me at half price?</h2>
      <figure className="left stack">
        <Stake spend={100} price={50} state="locked" />
        <figcaption>The big circle is the 100 XLM you’d spend. The small one is the 50 they lock.</figcaption>
      </figure>
      <div className="right stack stack-l">
        <p className="lead">If they mean it, they lock their own money. If you want out later, you sell them the coin and it’s yours, even if the coin gets frozen.</p>
        <p>
          You can still lose the rest, and you’ll know how much before you buy. If they don’t answer, you’ll know that too.
        </p>
        <Link to={`/ask?coin=${coin.code}-${coin.issuer}`} className="button primary">
          Ask them
        </Link>
      </div>
    </section>
  );
}
