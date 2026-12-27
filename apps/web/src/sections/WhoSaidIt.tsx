import { type Buyer, isUnderTen, shortAddress, STATEMENTS } from "@who-got-out/core";
import { People } from "@who-got-out/ui";
import { useState } from "react";
import { Link } from "react-router";
import { EXAMPLE, testnetTx } from "../data.ts";

const { buyers, voice } = EXAMPLE;
const suspects = new Set(buyers.filter((b) => isUnderTen(b) === voice.underTen).map((b) => b.account));

/** A real anonymous voice, and the chance to work out whose it is. `next` leads to saying something yourself. */
export function WhoSaidIt({ next }: { next?: boolean }) {
  const [guess, setGuess] = useState<Buyer>();
  return (
    <section className="band" id="speak">
      <h2 className="deal-question">
        “{STATEMENTS[voice.statement].replace("'", "’")}.” <span className="back">One of these {suspects.size} said it.</span> Which?
      </h2>
      <div className="speak-crowd">
        <People buyers={buyers} suspects={suspects} picked={guess?.account} onPick={setGuess} label={`${buyers.length} people, one for each buyer of a test coin. ${suspects.size} are violet: any of them could have said it.`} />
      </div>
      <div className="see-foot">
        <p role="status">
          {!guess
            ? "Tap whoever you think it was. The contract has a proof, and can’t tell either."
            : suspects.has(guess.account)
              ? `Could be ${shortAddress(guess.account)}. The proof fits all ${suspects.size} equally, so nobody can say.`
              : `Not ${shortAddress(guess.account)}. The proof says the speaker got back under 10%.`}
        </p>
        <a href={testnetTx(voice.hash)} target="_blank" rel="noreferrer" className="button">
          See the proof on-chain
        </a>
        {next && (
          <Link to="/try" className="button primary">
            Be one of the buyers
          </Link>
        )}
      </div>
      <p className="small">A test coin we made, with 40 accounts of ours. The proof is real.</p>
    </section>
  );
}
