import { formatXlm, MIN_PAID } from "@who-got-out/core";
import { useEffect } from "react";
import { useLocation } from "react-router";
import { DATA, testnetContract } from "../data.ts";

export function How() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <div className="stack stack-l">
      <title>How it works · Who Got Out</title>
      <h1>How it works</h1>

      <section className="stack">
        <h2>The money figures</h2>
        <p>
          Every trade on Stellar's exchange is public. For each account that bought a coin with XLM, we add up what it paid and what it got back by selling. If an
          account sold more of the coin than it bought, only the share it had bought counts: the rest was given to it, or it issued the coin.
        </p>
        <p>
          Stellar's public data goes back about a year. The figures don't cover trades for anything other than XLM, private deals, or coins sent as gifts. A buyer who still holds the coin counts as not having got money
          back yet. A seller can also buy their own coin, which makes the total paid look bigger than what other people lost.
        </p>
      </section>

      <section className="stack">
        <h2>The voices</h2>
        <p>
          We publish a fingerprint of each coin's buyer list in <a href={testnetContract}>a contract on Stellar</a>. The contract has no owner. Anyone can publish a
          list, and a list's id is calculated from its contents, so a wrong list can't pass for the right one.
        </p>
        <p>
          A buyer joins with the account they bought with. The contract checks they're on the list and paid at least {formatXlm(MIN_PAID)} XLM, and puts them in one of
          two groups: got back under 10%, or 10% or more.
        </p>
        <p>
          To speak, their browser makes a zero-knowledge proof: a proof that <em>someone in this group</em> says this, without revealing which one. The contract
          checks it, and lets each buyer speak once per list. A list covers a fixed period, so later buyers need a new one.
        </p>
      </section>

      <section className="stack">
        <h2>What it can't do</h2>
        <ul className="stack">
          <li>Joining is public. A coin's issuer can see who joined, just not who said what.</li>
          <li>If only a few have joined, a voice is easier to guess. If a whole group says the same thing, you know what each of them said. Joining and speaking minutes apart is a clue too.</li>
          <li>
            The proof hides you on the public ledger, not from the test network's servers. They can see your internet address when you join and when you speak. Use a
            different connection for each if that matters to you.
          </li>
          <li>A seller can buy their own coin from many accounts and speak as “buyers”. The money comes straight back to them, so the {formatXlm(MIN_PAID)} XLM minimum doesn't stop it. Strangers can't do that without paying the seller.</li>
          <li>A seller with thousands of accounts could also fill a group, which holds 4,096. And a buyer can hand their voice to someone else.</li>
          <li>Voices run on Stellar's test network, because the contract hasn't been audited. The money figures come from the real one.</li>
          <li>None of this says a coin is good or bad, and it isn't financial advice.</li>
        </ul>
      </section>

      <section className="stack" id="coins">
        <h2>How we chose the coins on the front page</h2>
        <p>
          In December 2026 we looked for coins first sold on or after 24 November that had taken in at least 20,000 XLM. We kept the ones where, by the time 20
          accounts had bought, one seller had received at least 90% of the money and at most one buyer had resold. That left these {DATA.snapshots.length}. The candidates came from a one-off look at recent trades, so there are surely others we missed. The rule describes how a
          coin was sold. An honest project selling its own coin can fit it too.
        </p>
        <p>You can look up any other coin on Stellar. If it has up to 3,000 trades for XLM, your browser counts them on the spot.</p>
      </section>
    </div>
  );
}
