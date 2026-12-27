import { parseAsset } from "@who-got-out/core";
import { Link, useSearchParams } from "react-router";
import { AskForm } from "../sections/AskForm.tsx";

/** The question, ready to send, for the coin you were told about. */
export function Ask() {
  const real = parseAsset(useSearchParams()[0].get("coin") ?? "");
  return (
    <div className="split">
      <title>Would you buy it back? · Who Got Out</title>
      <div className="ask-side">
        <AskForm real={real} heading="h1" />
      </div>
      <div className="stack stack-l words">
        <h2 className="title">Ask whoever told you to buy {real ? real.code : "a coin"}.</h2>
        <ol className="steps">
          <li>
            <strong>They get a day to answer.</strong> Saying yes means locking the money in a contract. If they don’t, you’ll know that too.
          </li>
          <li>
            <strong>You get an hour to buy.</strong> Hand the coins to the contract, and the promise is yours.
          </li>
          <li>
            <strong>You get a day to change your mind.</strong> Sell to them at that price, or keep the coins. They can’t stop you by refusing, or by freezing the coin.
          </li>
        </ol>
        <Link to="/how#buyback">What can still go wrong</Link>
      </div>
    </div>
  );
}
