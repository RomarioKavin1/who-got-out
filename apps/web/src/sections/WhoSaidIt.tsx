import { type Buyer, isUnderTen, shortAddress, STATEMENTS } from "@who-got-out/core";
import { Crowd } from "@who-got-out/ui";
import { useState } from "react";
import { Link } from "react-router";
import { EXAMPLE, testnetTx } from "../data.ts";

const { buyers, voice } = EXAMPLE;
const suspects = new Set(buyers.filter((b) => isUnderTen(b) === voice.underTen).map((b) => b.account));

/** A real anonymous voice, and the chance to work out whose it is. Nobody can. */
export function WhoSaidIt() {
  const [guess, setGuess] = useState<Buyer>();
  return (
    <section className="page-grid section">
      <div className="left stack stack-l">
        <h2 className="quote">“{STATEMENTS[voice.statement].replace("'", "’")}”</h2>
        <p className="lead">One of these {buyers.length} buyers of a test coin said that. Tap the one you think it was.</p>
      </div>
      <div className="voice-crowd crowd">
        <Crowd
          buyers={buyers}
          solid={suspects}
          picked={guess?.account}
          onPick={setGuess}
          label={`${buyers.length} circles, one for each buyer of a test coin. ${suspects.size} are solid: any of them could have said it.`}
        />
      </div>
      <div className="left stack">
        <p role="status" className="answer">
          {!guess
            ? `The ${suspects.size} solid circles got back under 10%. The contract has proof that one of them is speaking. It doesn't know which.`
            : suspects.has(guess.account)
              ? `Could be ${shortAddress(guess.account)}. The proof fits all ${suspects.size} solid circles equally well, so nothing can tell you if you're right. We don't know either.`
              : `Not ${shortAddress(guess.account)}. They got back 10% or more, and the proof says the speaker got back less. That's all it gives away.`}
        </p>
        <p>
          <a href={testnetTx(voice.hash)} target="_blank" rel="noreferrer">
            Look for a clue in the transaction
          </a>
        </p>
        <Link to="/try" className="button primary">
          Be one of the buyers
        </Link>
        <p className="small">This crowd is a test: {buyers.length} accounts we made on Stellar's test network. The voice and its proof are real.</p>
      </div>
    </section>
  );
}
