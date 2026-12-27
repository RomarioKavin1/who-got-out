import { type Buyer, isUnderTen, shortAddress, STATEMENTS } from "@who-got-out/core";
import { Crowd } from "@who-got-out/ui";
import { useState } from "react";
import { Link } from "react-router";
import { EXAMPLE, testnetTx } from "../data.ts";

const { buyers, voice } = EXAMPLE;
const suspects = new Set(buyers.filter((b) => isUnderTen(b) === voice.underTen).map((b) => b.account));

/** A real anonymous voice, and the chance to work out whose it is. */
export function WhoSaidIt() {
  const [guess, setGuess] = useState<Buyer>();
  return (
    <section className="section split split-flip">
      <div className="chat">
        <p className="bubble bubble-loud">{STATEMENTS[voice.statement].replace("'", "’")}.</p>
        <div className="card answer">
          <div className="crowd">
            <Crowd
              buyers={buyers}
              solid={suspects}
              picked={guess?.account}
              onPick={setGuess}
              label={`${buyers.length} dots, one for each buyer of a test coin. ${suspects.size} are black: any of them could have said it.`}
            />
          </div>
          <p role="status">
            {!guess
              ? `The ${suspects.size} black dots got back under 10%. The contract has proof that one of them is speaking. It doesn’t know which. Tap the one you think it was.`
              : suspects.has(guess.account)
                ? `Could be ${shortAddress(guess.account)}. The proof fits all ${suspects.size} black dots equally well, so nothing can tell you if you’re right. We don’t know either.`
                : `Not ${shortAddress(guess.account)}. They got back 10% or more, and the proof says the speaker got back less. That’s all it gives away.`}
          </p>
        </div>
      </div>
      <div className="stack stack-l words">
        <h2 className="title">One of these buyers said that. Guess which.</h2>
        <p className="lead">People who bought can say what happened, and prove they bought, without showing which buyer they are.</p>
        <p>This crowd is a test. We made its {buyers.length} accounts on Stellar’s test network, and chose what this one says. The proof is real.</p>
        <div className="row">
          <Link to="/try" className="button primary">
            Be one of the buyers
          </Link>
          <a href={testnetTx(voice.hash)} target="_blank" rel="noreferrer" className="button">
            Look for a clue
          </a>
        </div>
      </div>
    </section>
  );
}
