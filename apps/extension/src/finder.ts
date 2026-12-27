// Walks the page for coins without changing it, a few milliseconds at a time.
import { type Found, mentionsStellar, type NameList, scanText, scanUrl } from "@who-got-out/core/scan";

export type OnFound = (found: Found, node: Text | HTMLAnchorElement) => void;

const SLICE_MS = 6;
/** One huge block of text full of coins could otherwise freeze the page. */
const MAX_TEXT = 50_000;
const MAX_PER_TEXT = 20;
/** Places where text is being written, or isn't shown. */
const SKIP = "script,style,noscript,template,textarea,input,select,svg,[contenteditable=''],[contenteditable=true],[data-who-got-out]";

export class Finder {
  readonly #onFound: OnFound;
  readonly #names: NameList;
  readonly #queue: Iterator<Node>[] = [];
  readonly #observer = new MutationObserver((records) => this.#changed(records));
  /** Text already looked at, so an unrelated change nearby doesn't repeat the work. */
  #seen = new WeakMap<Node, string>();
  #scheduled = false;
  /** Whether this page is about Stellar. Coin names alone only count on such pages. */
  aboutStellar = false;
  onAboutStellar?: () => void;
  /** Called when the page has changed and everything new has been read. */
  onSettled?: () => void;

  constructor(names: NameList, onFound: OnFound) {
    this.#names = names;
    this.#onFound = onFound;
  }

  start() {
    this.#noticeStellar(document.title);
    this.#add(document.body);
    this.#observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["href"] });
  }

  stop() {
    this.#observer.disconnect();
    this.#queue.length = 0;
    this.#seen = new WeakMap();
  }

  #changed(records: MutationRecord[]) {
    for (const r of records) {
      if (r.type === "childList") r.addedNodes.forEach((n) => this.#add(n));
      else this.#add(r.target);
      if (r.removedNodes.length) this.#schedule();
    }
  }

  #add(root: Node) {
    if (root instanceof Element ? root.closest(SKIP) : root.parentElement?.closest(SKIP)) return;
    this.#queue.push(walk(root));
    this.#schedule();
  }

  #schedule() {
    if (this.#scheduled) return;
    this.#scheduled = true;
    requestIdleCallback(
      (deadline) => {
        this.#scheduled = false;
        this.#work(Math.min(SLICE_MS, Math.max(deadline.timeRemaining(), 2)));
      },
      { timeout: 1000 },
    );
  }

  #work(budget: number) {
    const end = performance.now() + budget;
    while (this.#queue.length) {
      const next = this.#queue[0]!.next();
      if (next.done) this.#queue.shift();
      else this.#look(next.value);
      if (performance.now() > end) return this.#schedule();
    }
    this.onSettled?.();
  }

  #look(node: Node) {
    if (node instanceof HTMLAnchorElement) {
      // "#" is how menus and icons are often made. It leads to this same page, not to a coin.
      if (node.getAttribute("href")?.startsWith("#")) return;
      const href = node.href;
      if (this.#seen.get(node) === href) return;
      this.#seen.set(node, href);
      const found = scanUrl(href);
      if (found) this.#onFound(found, node);
      return;
    }
    const text = node.nodeValue ?? "";
    if (text.length < 2 || this.#seen.get(node) === text) return;
    this.#seen.set(node, text);
    if (!this.aboutStellar) this.#noticeStellar(text);
    for (const m of scanText(text.slice(0, MAX_TEXT), this.aboutStellar ? this.#names : undefined).slice(0, MAX_PER_TEXT)) this.#onFound(m, node as Text);
  }

  #noticeStellar(text: string) {
    if (this.aboutStellar || !mentionsStellar(text)) return;
    this.aboutStellar = true;
    // Text above this point was read without looking for names, so go over it again.
    this.#seen = new WeakMap();
    if (document.body) this.#queue.push(walk(document.body));
    this.#schedule();
    this.onAboutStellar?.();
  }
}

function* walk(root: Node): Generator<Node> {
  if (root.nodeType === Node.TEXT_NODE) return void (yield root);
  if (!(root instanceof Element)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => {
    if (n.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
    if ((n as Element).matches(SKIP)) return NodeFilter.FILTER_REJECT;
    return n instanceof HTMLAnchorElement ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
  });
  if (root instanceof HTMLAnchorElement) yield root;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) yield n;
}
