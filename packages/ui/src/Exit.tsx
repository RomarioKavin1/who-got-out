import { type Asset, exitNow, exitText, isAccount } from "@who-got-out/core";
import { type FormEvent, useState } from "react";
import { useLoad } from "./hooks.ts";

/** What an account still has of a coin, and what selling it all would bring now. Live, so it can take a few seconds. */
export function ExitNow({ asset, account, yours }: { asset: Asset; account: string; yours?: boolean }) {
  const [exit, retry] = useLoad((signal) => exitNow(asset, account, signal), [asset.code, asset.issuer, account]);
  return (
    <>
      <p role="status">
        {exit.state === "loading" && `Checking what ${yours ? "you" : "that account"} could get out now…`}
        {exit.state === "failed" && exit.message}
        {exit.state === "ready" && exitText(asset.code, exit.value, yours)}
      </p>
      {exit.state === "failed" && (
        <button type="button" className="button" onClick={retry}>
          Try again
        </button>
      )}
    </>
  );
}

/** The same for someone who already bought: their own address, their own way out. */
export function YourExit({ asset }: { asset: Asset }) {
  const [account, setAccount] = useState("");
  const [wrong, setWrong] = useState(false);
  const check = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("account")).trim();
    setWrong(!isAccount(text));
    setAccount(isAccount(text) ? text : "");
  };
  return (
    <details className="your-exit">
      <summary>Already hold it? See what you could get out</summary>
      <form className="stack" onSubmit={check}>
        <div className="ask-line">
          <input name="account" aria-label="Your Stellar address" placeholder="Your address (G…)" autoComplete="off" spellCheck={false} />
          <button type="submit" className="button">
            Check
          </button>
        </div>
        {wrong && <p role="alert">That isn’t a Stellar address. It starts with G and has 56 characters.</p>}
        {account && <ExitNow asset={asset} account={account} yours />}
        <p className="small">Never paste a secret key, which starts with S. Your address goes to Stellar’s public data server and nowhere else.</p>
      </form>
    </details>
  );
}
