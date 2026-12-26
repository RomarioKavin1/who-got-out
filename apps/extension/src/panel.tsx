import { parseAsset } from "@who-got-out/core";
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { CoinDetails } from "./CoinDetails.tsx";
import type { PanelMessage } from "./messages.ts";

const query = new URLSearchParams(location.search);
const asset = parseAsset(query.get("coin") ?? "");
// The page's own address isn't known here, so this goes to whoever opened the panel. It only ever
// says "this tall" or "close".
const tell = (m: PanelMessage) => parent.postMessage(m, "*");

function Panel() {
  const box = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const watch = new ResizeObserver(() => tell({ whoGotOut: "height", height: box.current!.offsetHeight }));
    watch.observe(box.current!);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && tell({ whoGotOut: "close" });
    addEventListener("keydown", onKey);
    closeButton.current?.focus();
    return () => {
      watch.disconnect();
      removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div className="frame" ref={box}>
      <div className="frame-bar">
        <span className="soft small">Who Got Out</span>
        <button type="button" className="button small" ref={closeButton} onClick={() => tell({ whoGotOut: "close" })}>
          Close
        </button>
      </div>
      {asset ? <CoinDetails asset={asset} named={query.has("named")} /> : <p>That isn't a Stellar coin.</p>}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Panel />);
