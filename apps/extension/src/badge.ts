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

  constructor(asset: Asset, open: Open, corner = false) {
    this.host.dataset.whoGotOut = "badge";
    const root = this.host.attachShadow({ mode: "closed", delegatesFocus: true });
    const style = document.createElement("style");
    style.textContent = themeCss + css;
    this.#button.type = "button";
    if (corner) this.#button.className = "corner";
    this.#button.setAttribute("aria-haspopup", "dialog");
    this.#button.addEventListener("click", (e) => {
      // The badge often sits inside a link or a clickable row.
      e.preventDefault();
      e.stopPropagation();
      if (looksNormal(this.host)) open(this.host);
    });
    root.append(style, this.#button);
    this.say(asset.code, "…");
  }

  /** `name`: the coin's code, or "A coin named X" when the page doesn't say which X it means. */
  say(name: string, text: string) {
    this.#button.textContent = `${name}: ${text}`;
    this.#button.setAttribute("aria-label", `Who Got Out. ${name}: ${text}. Open details`);
  }
}

/** Clears the corner of the screen, in case the badges there cover something. */
export function hideButton(onClick: () => void): HTMLElement {
  const host = document.createElement("span");
  host.dataset.whoGotOut = "hide";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "corner hide";
  button.textContent = "Hide";
  button.setAttribute("aria-label", "Hide Who Got Out’s badges in this corner");
  button.addEventListener("click", onClick);
  const style = document.createElement("style");
  style.textContent = themeCss + css;
  host.attachShadow({ mode: "closed" }).append(style, button);
  return host;
}

/** A site could stretch a badge over its own buttons, or make it invisible, to have people click it unawares. */
const looksNormal = (host: HTMLElement) => host.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && host.getBoundingClientRect().height < 120;

const CONTROLS = "a,button,summary,label,[role=button],[role=link],option";
const MENUS = "nav,[role=navigation],[role=menu],[role=menubar],[role=tablist]";

/**
 * Puts the badge after the text or link, but only where text flows normally, so the site's layout
 * stays as it was. "no-room": it would be cut off or push things around. "skip": a menu or an icon.
 */
export function place(badge: HTMLElement, node: Text | HTMLAnchorElement): "placed" | "no-room" | "skip" {
  const start = node instanceof Text ? node.parentElement : node;
  // Never in something being written: the badge would end up in the person's text.
  if (start?.closest("pre")) return "no-room"; // code, where a badge would be an extra line
  if (!start?.isConnected || start.isContentEditable || document.designMode === "on" || start.closest(MENUS) || !node.textContent?.trim()) return "skip";
  // Never inside a link or button: a button can't contain another one.
  let after: ChildNode = start.closest<HTMLElement>(CONTROLS) ?? node;
  // Step out of short unbreakable runs, such as an amount and its coin, so the line can still wrap.
  for (let p = after.parentElement; p; p = after.parentElement) {
    const s = getComputedStyle(p);
    if (s.display !== "inline" || s.whiteSpace !== "nowrap") break;
    after = p;
  }
  const parent = after.parentElement!;
  if (!/^(block|inline|inline-block|list-item|table-cell|flow-root)$/.test(getComputedStyle(parent).display)) return "no-room";
  if (after instanceof Element) {
    const s = getComputedStyle(after);
    if (s.float !== "none" || s.position === "absolute" || s.position === "fixed") return "no-room";
  }
  after.after(badge);
  if (isCutOff(badge)) {
    badge.remove();
    return "no-room";
  }
  return "placed";
}

/** A badge this tall has wrapped, in a space too narrow for it. */
const TWO_LINES = 44;

function isCutOff(badge: HTMLElement): boolean {
  const { right, bottom, width, height } = badge.getBoundingClientRect();
  if (!width) return false; // in a part of the page that isn't shown yet
  if (height > TWO_LINES) return true;
  // Rows with a fixed height don't grow, so the badge would lie across the next one.
  if (bottom > badge.parentElement!.getBoundingClientRect().bottom + 4) return true;
  if (right > document.documentElement.clientWidth) return true;
  for (let box = badge.parentElement; box && box !== document.body; box = box.parentElement) {
    const s = getComputedStyle(box);
    const edge = box.getBoundingClientRect();
    if (s.overflowX !== "visible" && right > edge.right + 1) return true;
    if (s.overflowY === "hidden" && bottom > edge.bottom + 1) return true;
  }
  return false;
}
