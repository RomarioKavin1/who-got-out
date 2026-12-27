import { type Buyer, formatXlm, isUnderTen } from "@who-got-out/core";
import { Crowd, useLoad } from "@who-got-out/ui";
import { useState } from "react";
import { Link } from "react-router";
import { DATA } from "../data.ts";

/** A real coin whose crowd fits a phone. */
const coin = DATA.snapshots.find((s) => s.code === "GREENLIGHT") ?? DATA.snapshots[0]!;

/** You choose who you'd have been before you see what happened to anyone. */
export function TakePlace() {
  const [buyers] = useLoad(() => DATA.buyers!(coin), []);
  const [you, setYou] = useState<Buyer>();
  const [drained, setDrained] = useState(false);
  const list = buyers.state === "ready" ? buyers.value : [];
  const anyone = () => setYou(list[Math.floor(Math.random() * list.length)]);
  const few = list.filter(isUnderTen).length;

  return (
    <section className="page-grid section">
      <div className="place-words stack stack-l">
        <h2 className="title">Pick who you’d have been</h2>
        <p className={you ? "" : "lead"}>
          Each circle is an account that really bought {coin.code}. Bigger circles paid more.{" "}
          {!you && <>Their money, in <strong className="back">blue</strong>, is still there. Tap one to be them.</>}
          {you && <>The <strong className="back">blue</strong> is the money they got back.</>}
        </p>
      </div>
      <div className="place-crowd crowd">
        {list.length ? (
          <Crowd
            buyers={list}
            label={`${list.length} circles, one for each account that bought ${coin.code}. ${drained ? `${few} are empty or nearly empty.` : "All are full."}`}
            picked={you?.account}
            onPick={setYou}
            drain={you ? "now" : "wait"}
            onDrained={() => setDrained(true)}
          />
        ) : (
          <canvas aria-hidden />
        )}
      </div>
      <div className="place-answer stack">
        <div role="status" className="stack">
          {you && <p className="lead">You’d have paid {formatXlm(you.paid)} XLM.</p>}
          {you && !drained && <p className="lead">Now try to sell…</p>}
          {you && drained && (
            <>
              <p className="lead">{you.back ? `You’d have got ${formatXlm(you.back)} XLM back.` : "You’d have got nothing back."}</p>
              <p>
                {isUnderTen(you)
                  ? `${few} of these ${list.length} buyers got back less than a tenth. Some may not have tried to sell yet.`
                  : `You’d be one of only ${list.length - few} who got back a tenth or more. The other ${few} didn’t. Some may not have tried to sell yet.`}
              </p>
            </>
          )}
        </div>
        <button type="button" className="button primary" onClick={anyone} disabled={!list.length}>
          {you ? "Be someone else" : "Choose for me"}
        </button>
        {drained && <Link to={`/coin/${coin.code}-${coin.issuer}`}>See everything about {coin.code}</Link>}
        {buyers.state === "failed" && <p role="alert">{buyers.message}</p>}
      </div>
    </section>
  );
}
