import { formatXlm, MIN_PAID } from "@who-got-out/core";
import { type ReactNode, useEffect } from "react";
import { useLocation } from "react-router";
import { BUYBACK, DATA, REPEAT_ACCOUNTS, testnetContract } from "../data.ts";

/** A question with a one-line answer. The rest opens one at a time. */
function Question({ id, asks, answer, children }: { id: string; asks: string; answer: string; children: ReactNode }) {
  const open = useLocation().hash === `#${id}`;
  return (
    <section id={id} className="question">
      <h2>{asks}</h2>
      <p className="lead">{answer}</p>
      <details name="how" open={open}>
        <summary>The details</summary>
        <div className="stack">
          {children}
        </div>
      </details>
    </section>
  );
}

export function How() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <>
      <title>How it works · Who Got Out</title>
      <h1 className="deal-question">
        Public trades. Locked money. <span className="back">Nameless buyers.</span>
      </h1>
      <Question id="money" asks="How do you know who got out?" answer="Every trade on Stellar is public. We add them up, buyer by buyer.">
        <p>
          Every trade on Stellar's exchange is public. For each account that bought a coin with XLM, we add up what it paid and what it got back by selling. If an
          account sold more of the coin than it bought, only the share it had bought counts: the rest was given to it, or it issued the coin.
          We don't look at the order, so money from an earlier sale can count towards a later purchase. A payment that passes through the coin on its way to another also counts as buying it.
        </p>
        <p>
          Stellar's public data goes back about a year. The figures don't cover trades for anything other than XLM, private deals, or coins sent as gifts. A buyer who still holds the coin counts as not having got money
          back yet. We say an account got its money back once 99% or more of it came back. A seller can also buy their own coin, which makes the total paid look bigger than what other people lost. Some accounts that got their money back sold more of a coin than they had bought, so they may have been sellers too: 55 of 521 across the coins we counted.
        </p>
      </Question>

      <Question id="voices" asks="How can a buyer speak without being named?" answer="A proof shows that one of them said it, and can’t show which.">
        <p>
          We publish a fingerprint of each coin's buyer list in <a href={testnetContract()}>a contract on Stellar</a>. The contract has no owner. Anyone can publish a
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
      </Question>

      <Question id="buyback" asks="What does “buy it back” promise?" answer="If they say yes, their money is locked before you spend yours. Freezing the coins can’t stop you being paid.">
        <p>
          You set the terms: which coin, how many, and what they'd pay. They go into <a href={testnetContract(BUYBACK)}>a second contract</a>, so the question, the
          time you asked and whether anyone answered are all public. Whoever says yes locks the XLM on exactly those terms. Your hour to buy starts when they answer, so
          answering late can't leave you short of time.
        </p>
        <p>
          You buy the coin and hand it to the contract. For the next 24 hours you can sell it to them at that price, or take it back and keep it. The payment never
          moves the coin, so the issuer can't stop it by freezing or taking back what you handed over. If the issuer freezes the coins while you still have them, having them
          is enough. If the issuer blocks the contract instead, you're still paid when you sell, and the coins are destroyed so that nobody can keep both.
        </p>
        <p>
          Someone who bought the coin before can prove it as they answer, without showing which buyer they are. The proof only counts for that question, coin and
          account. It carries a code that is the same for every promise that member of the buyer list makes, so your browser can say how many they've made. Anyone can publish
          a buyer list, so your browser rebuilds it first, and only accepts one that covers every public trade up to your question. One buyer can still publish several such
          lists and use each once, so don't read separate promises as separate people.
        </p>
        <p>What it can't do:</p>
        <ul className="stack list">
          <li>If the seller answers from another account, they keep the difference between what you paid and what they locked. You could still lose that much.</li>
          <li>Nothing is promised until you've handed the coins over. A few issuers can take coins back from your account. If they do that before you hand the coins over, you'd have none to give. If they also block the contract, they can do it after that too, and you wouldn't be paid.</li>
          <li>Some coins can't be used: ones where the issuer approves every holder, or where the issuer's account is gone.</li>
          <li>For the person answering: if the issuer freezes the coins or blocks the contract, they still pay, and may never get the coins, even if they're unfrozen later. A buyer working with the issuer could get paid and keep the coins that way. Someone could also ask about a worthless coin they issued themselves. Only say yes for a coin you know.</li>
          <li>It runs on Stellar's test network with test money, and hasn't been audited. With real money, a promise like this can be a regulated financial product.</li>
        </ul>
      </Question>

      <Question id="limits" asks="What can’t a voice do?" answer="Hide you in a small crowd, or stop a seller from posing as a buyer.">
        <ul className="stack list">
          <li>Joining is public. A coin's issuer can see who joined, just not who said what.</li>
          <li>If only a few have joined, a voice is easier to guess. If a whole group says the same thing, you know what each of them said. Joining and speaking minutes apart is a clue too. The proof shows how many had joined when it was made, so people who join later don’t hide you.</li>
          <li>
            The proof hides you on the public ledger, not from the test network's servers. They can see your internet address when you join and when you speak. Use a
            different connection for each if that matters to you.
          </li>
          <li>A seller can buy their own coin from many accounts and speak as “buyers”. The money comes straight back to them, so the {formatXlm(MIN_PAID)} XLM minimum doesn't stop it. Strangers can't do that without paying the seller.</li>
          <li>A seller who joins with accounts like that knows which ones are theirs, so those accounts don’t hide you from the seller.</li>
          <li>On the test network, a new account gets free money to send your voice from. On the real one, whoever paid for that account could be traced.</li>
          <li>A seller with thousands of accounts could also fill a group, which holds 4,096. And a buyer can hand their voice to someone else.</li>
          <li>Voices run on Stellar's test network, because the contract hasn't been audited. The money figures come from the real one.</li>
          <li>None of this says a coin is good or bad, and it isn't financial advice.</li>
        </ul>
      </Question>

      <Question id="coins" asks="Which coins did you count?" answer={`${DATA.snapshots.length} where one account took in almost all the early money.`}>
        <p>
          In December 2026 we looked for coins first sold on or after 24 November that had taken in at least 20,000 XLM. We kept the ones where, by the time 20
          accounts had bought, one seller had received at least 90% of the money and at most one buyer had resold. That left these {DATA.snapshots.length}. The candidates came from a one-off look at recent trades, so there are surely others we missed. {REPEAT_ACCOUNTS.toLocaleString("en")} of the accounts bought five or more of these coins, so some may be bots, or belong to sellers. The rule describes how a
          coin was sold. An honest project selling its own coin can fit it too.
        </p>
        <p>You can look up any other coin on Stellar. If it has up to 3,000 trades for XLM, your browser counts them on the spot.</p>
      </Question>
    </>
  );
}
