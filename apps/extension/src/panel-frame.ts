// Shows the details panel over the page. The panel is one of the extension's own pages in a frame, so
// the site can't read it or change what it says. The site can still move, cover or hide the frame.
import type { Asset } from "@who-got-out/core/scan";
import type { PanelMessage } from "./messages.ts";

const WIDTH = 380;
const GAP = 8;

let close: (() => void) | null = null;

export function closePanel() {
  close?.();
}

export function openPanel(asset: Asset, anchor: HTMLElement, byName: boolean) {
  closePanel();
  const host = document.createElement("div");
  host.dataset.whoGotOut = "panel";
  // Top layer: above everything on the page, whatever z-index it uses.
  host.popover = "manual";
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-label", "Who Got Out");
  host.style.cssText = "all: initial; position: fixed; inset: auto; margin: 0; padding: 0; border: 0; background: none; overflow: visible;";
  const root = host.attachShadow({ mode: "closed" });
  const frame = document.createElement("iframe");
  const src = new URL(chrome.runtime.getURL("panel.html"));
  src.search = new URLSearchParams({ coin: `${asset.code}-${asset.issuer}`, ...(byName && { named: "1" }) }).toString();
  frame.src = src.href;
  frame.allow = "clipboard-write"; // for "Copy a reply"
  frame.title = `Who Got Out: ${asset.code}`;
  frame.style.cssText = "display: block; width: 100%; height: 100%; border: 1.5px solid #14131a; border-radius: 20px; box-sizing: border-box; background: #fff; color-scheme: normal;";
  root.append(frame);
  document.documentElement.append(host);
  host.showPopover();

  let height = 240;
  const position = () => {
    const a = anchor.getBoundingClientRect();
    const width = Math.min(WIDTH, innerWidth - 2 * GAP);
    const below = innerHeight - a.bottom - 2 * GAP;
    const above = a.top - 2 * GAP;
    const h = Math.min(height, Math.max(below, above, 160));
    host.style.width = `${width}px`;
    host.style.height = `${h}px`;
    host.style.left = `${Math.max(GAP, Math.min(a.left, innerWidth - width - GAP))}px`;
    host.style.top = `${h <= below || below >= above ? a.bottom + GAP : a.top - GAP - h}px`;
  };
  position();

  const onMessage = (m: PanelMessage) => {
    if (m.type === "panel-close") close?.();
    else if (m.type === "panel-height") {
      height = m.height + 3; // and its border
      position();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close?.();
  };
  const onPointer = (e: PointerEvent) => {
    if (e.target !== host && e.target !== anchor) close?.();
  };
  const listening = new AbortController();
  const { signal } = listening;
  chrome.runtime.onMessage.addListener(onMessage);
  addEventListener("keydown", onKey, { signal, capture: true });
  addEventListener("pointerdown", onPointer, { signal, capture: true });
  addEventListener("scroll", position, { signal, capture: true, passive: true });
  addEventListener("resize", position, { signal, passive: true });
  close = () => {
    close = null;
    listening.abort();
    chrome.runtime.onMessage.removeListener(onMessage);
    host.remove();
    anchor.focus();
  };
}
