import { parseAsset } from "@who-got-out/core";
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { CoinDetails } from "@who-got-out/ui";
import { WatchButton } from "./Watching.tsx";
import { SITE } from "./config.ts";
import { CONTRACT, DATA } from "./data.ts";
import type { PanelMessage } from "./messages.ts";

const query = new URLSearchParams(location.search);
const asset = parseAsset(query.get("coin") ?? "");
const tab = chrome.tabs.getCurrent();
const tell = async (m: PanelMessage) => {
  const id = (await tab)?.id;
  // Fails when the page has just closed the panel, which is fine.
  if (id !== undefined) await chrome.tabs.sendMessage(id, m, { frameId: 0 }).catch(() => {});
};

function Panel() {
  const box = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const watch = new ResizeObserver(() => void tell({ type: "panel-height", height: box.current!.offsetHeight }));
    watch.observe(box.current!);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && void tell({ type: "panel-close" });
    addEventListener("keydown", onKey);
    closeButton.current?.focus();
    return () => {
      watch.disconnect();
      removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div className="frame" ref={box}>
      <div className="panel-bar">
        <strong>Who Got Out</strong>
        <button type="button" className="button" ref={closeButton} onClick={() => void tell({ type: "panel-close" })}>
          Close
        </button>
      </div>
      {asset ? <CoinDetails asset={asset} named={query.has("named")} data={DATA} contract={CONTRACT} site={SITE}><WatchButton asset={asset} /></CoinDetails> : <p>That isn't a Stellar coin.</p>}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Panel />);
