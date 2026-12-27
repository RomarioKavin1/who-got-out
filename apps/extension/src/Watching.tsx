import { type Asset, assetKey, watchText } from "@who-got-out/core";
import { messageOf } from "@who-got-out/ui";
import { useEffect, useState } from "react";
import type { WatchAnswer, WatchRequest } from "./messages.ts";
import { changesOf, WATCHED, type Watched, watchedCoins } from "./watch.ts";

/** The list as it is now, and a way to change it. */
function useWatched() {
  const [list, setList] = useState<Watched[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    void watchedCoins().then(setList);
    const onChange = (c: Record<string, chrome.storage.StorageChange>) => WATCHED in c && setList((c[WATCHED]!.newValue as Watched[] | undefined) ?? []);
    chrome.storage.local.onChanged.addListener(onChange);
    return () => chrome.storage.local.onChanged.removeListener(onChange);
  }, []);
  const ask = async (m: WatchRequest) => {
    setBusy(true);
    setError(undefined);
    try {
      const a = await chrome.runtime.sendMessage<WatchRequest, WatchAnswer>(m);
      // Errors lose their type on the way here, and this one means there was no connection.
      if ("error" in a) setError(messageOf(a.error === "Failed to fetch" ? new TypeError(a.error) : { message: a.error }));
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  };
  return { list, busy, error, ask };
}

/** On a coin's details. */
export function WatchButton({ asset }: { asset: Asset }) {
  const { list, busy, error, ask } = useWatched();
  if (!list) return null;
  const on = list.some((w) => assetKey(w.asset) === assetKey(asset));
  return (
    <div className="stack">
      <button type="button" className="button" disabled={busy} onClick={() => void ask({ type: on ? "watch-stop" : "watch-start", asset })}>
        {busy ? "One moment…" : on ? "Stop keeping an eye on it" : "Keep an eye on it"}
      </button>
      <p className="small" role="status">
        {error ?? (on ? "Checked every hour while your browser is open. The extension’s icon shows a number if it gets harder to sell, or the issuer switches on freezing." : "")}
      </p>
    </div>
  );
}

const time = (at: number) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** In the popup: every coin they keep an eye on, then and now. */
export function Watching({ open }: { open: (a: Asset) => void }) {
  const { list, busy, error, ask } = useWatched();
  if (!list?.length) return null;
  return (
    <section className="stack wide" aria-label="Coins you’re keeping an eye on">
      <h2>You’re keeping an eye on</h2>
      <p className="small">What you’d have left if you bought with 100 XLM and sold straight back.</p>
      <ul className="stack wide">
        {list.map((w) => {
          const changes = changesOf(w);
          return (
            <li key={assetKey(w.asset)} className="stack wide">
              <button type="button" className="button coin" onClick={() => open(w.asset)}>
                <strong>{w.asset.code}</strong>
                <span className="small">
                  {time(w.then.at)}: {watchText(w.asset.code, w.then)}
                </span>
                <span className="small">
                  {time(w.now.at)}: {watchText(w.asset.code, w.now)}
                </span>
              </button>
              {changes.map((c) => (
                <p key={c} className="notice">
                  {c}
                </p>
              ))}
              {changes.length > 0 && (
                <button type="button" className="button" disabled={busy} onClick={() => void ask({ type: "watch-seen", asset: w.asset })}>
                  Got it
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="button" disabled={busy} onClick={() => void ask({ type: "watch-check" })}>
        {busy ? "Checking…" : "Check now"}
      </button>
      <p role="status">{error}</p>
    </section>
  );
}
