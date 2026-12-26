// The badge beside a coin. It's added next to the page's own content and never changes it: splitting
// a site's text can crash sites that manage their own page, as most modern ones do.
import type { Asset } from "@who-got-out/core/scan";
import css from "./badge.css";
import theme from "../../../packages/ui/src/theme.css";

/** Shared colours and type, scoped to one badge so that neither side's styles leak. */
export const themeCss = theme.replaceAll(":root", ":host");

export type Open = (anchor: HTMLElement) => void;

export class Badge {
  /** Sits in the page. The page can't see inside it. */
  readonly host = document.createElement("span");
  readonly #button = document.createElement("button");

  constructor(asset: Asset, open: Open, site = false) {
    this.host.dataset.whoGotOut = "badge";
    const root = this.host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = themeCss + css;
    this.#button.type = "button";
    if (site) this.#button.className = "site";
    this.#button.setAttribute("aria-haspopup", "dialog");
    this.#button.addEventListener("click", (e) => {
      // The badge often sits inside a link or a clickable row.
      e.preventDefault();
      e.stopPropagation();
      open(this.host);
    });
    root.append(style, this.#button);
    this.say(asset.code, "…");
  }

  say(code: string, text: string) {
    this.#button.textContent = `${code}: ${text}`;
    this.#button.setAttribute("aria-label", `Who Got Out. ${code}: ${text}. Open details`);
  }
}

/** Where the badge goes: after the text or link, and outside any box that would cut it off. */
export function place(badge: HTMLElement, node: Text | HTMLAnchorElement): boolean {
  const start = node instanceof Text ? node.parentElement : node;
  if (!start?.isConnected) return false;
  // Never inside a link or button: a button can't contain another one.
  const outer = start.closest<HTMLElement>("a,button,summary,label,[role=button],[role=link],option");
  let after: ChildNode = outer ?? node;
  for (let box = after.parentElement, i = 0; box && i < 3; box = box.parentElement, i++) {
    const s = getComputedStyle(box);
    if (s.textOverflow !== "ellipsis" && !(s.overflowX === "hidden" && s.whiteSpace === "nowrap")) break;
    after = box;
  }
  after.after(badge);
  return true;
}
