// Runs on every page: finds Stellar coins and puts a badge beside them. Everything about the page
// stays on this device. Only a coin's public id is ever looked up.
import { type Asset, assetKey, type Found, listedCoins, scanUrl } from "@who-got-out/core/scan";
import { Badge, place } from "./badge.ts";
import { MEASURED, SITE } from "./config.ts";
import { Finder } from "./finder.ts";
import { type BadgeAnswer, type BadgeRequest, type PageAnswer, type PageRequest, PAUSED, pausedHosts } from "./messages.ts";
import { closePanel, openPanel } from "./panel-frame.ts";

/** Coins we look up on our own, per page. The rest wait for a click, to go easy on Stellar's servers. */
const MAX_LOOKUPS = 8;
/** A site listing more coins than this is an exchange or a wallet, not a coin's own website. */
const MAX_OWN = 3;
/** Badges in the corner of the screen, so they never cover much of the page. */
const MAX_CORNER = 3;

const host = location.hostname.replace(/^www\./, "");
const measured = new Map(MEASURED.map((m) => [assetKey(m), m]));
const names = new Map<string, Asset[]>();
for (const { code, issuer } of MEASURED) names.set(code, [...(names.get(code) ?? []), { code, issuer }]);

class Page {
  readonly coins = new Map<string, Asset>();
  readonly accounts = new Set<string>();
  own: Asset[] = [];
  readonly #badges = new Map<string, Badge[]>();
  readonly #texts = new Map<string, string>();
  readonly #finder = new Finder(names, (found, node) => this.#found(found, node));
  /** A coin is looked up once its badge is on screen. */
  readonly #visible = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      this.#visible.unobserve(e.target);
      const key = this.#waiting.get(e.target);
      if (key) void this.#lookUp(key);
    }
  });
  readonly #waiting = new WeakMap<Element, string>();
  #lookups = 0;
  #corner?: HTMLElement;
  readonly #cornerBadges = new Map<string, Badge>();

  start() {
    const own = MEASURED.filter((m) => m.domain === host);
    if (own.length) this.#showSite(own);
    this.#finder.onAboutStellar = () => {
      if (!own.length) void this.#readToml();
    };
    this.#finder.start();
  }

  stop() {
    this.#finder.stop();
    this.#visible.disconnect();
    closePanel();
    this.#corner?.remove();
    for (const list of this.#badges.values()) for (const b of list) b.host.remove();
  }

  #found(found: Found, node: Text | HTMLAnchorElement) {
    if (found.kind === "account") return void this.accounts.add(found.account);
    const asset = found.kind === "asset" ? found.asset : found.assets[0]!;
    const key = assetKey(asset);
    this.coins.set(key, asset);
    const y = (node instanceof Text ? node.parentElement! : node).getBoundingClientRect().top;
    const badges = (this.#badges.get(key) ?? []).filter((b) => b.host.isConnected);
    // One badge per screenful: a trading page can name the same coin on every row.
    if (badges.some((b) => Math.abs(b.host.getBoundingClientRect().top - y) < innerHeight)) return;
    const byName = found.kind === "name";
    const badge = this.#badge(asset, byName);
    const where = place(badge.host, node);
    if (where === "no-room") this.#showInCorner(asset, byName);
    if (where !== "placed") return;
    this.#badges.set(key, [...badges, badge]);
    this.#lookUpOnceSeen(badge, key);
  }

  #badge(asset: Asset, byName: boolean, corner = false): Badge {
    const badge = new Badge(
      asset,
      (anchor) => {
        void this.#lookUp(assetKey(asset), true);
        openPanel(asset, anchor, byName);
      },
      corner,
    );
    this.#say(badge, asset);
    return badge;
  }

  #lookUpOnceSeen(badge: Badge, key: string) {
    if (this.#texts.has(key)) return;
    this.#waiting.set(badge.host, key);
    this.#visible.observe(badge.host);
  }

  #say(badge: Badge, asset: Asset) {
    const key = assetKey(asset);
    const text = measured.get(key)?.badge ?? this.#texts.get(key);
    if (measured.has(key)) this.#texts.set(key, text!);
    badge.say(asset.code, text ?? "see its buyers");
  }

  async #lookUp(key: string, asked = false) {
    if (this.#texts.has(key) || (!asked && this.#lookups >= MAX_LOOKUPS)) return;
    this.#lookups++;
    const asset = this.coins.get(key)!;
    let answer: BadgeAnswer;
    try {
      answer = await chrome.runtime.sendMessage<BadgeRequest, BadgeAnswer>({ type: "badge", asset });
    } catch {
      return; // the extension was updated or removed while this page was open
    }
    // On failure the badge keeps inviting a click; the panel then explains and offers a retry.
    if ("error" in answer) return;
    this.#texts.set(key, answer.text ?? "no such coin on Stellar");
    for (const b of this.#badges.get(key) ?? []) this.#say(b, asset);
    const inCorner = this.#cornerBadges.get(key);
    if (inCorner) this.#say(inCorner, asset);
  }

  /** Stellar websites list their own coins in a public file. It's on the site already being visited. */
  async #readToml() {
    try {
      const res = await fetch("/.well-known/stellar.toml", { credentials: "omit" });
      if (!res.ok) return;
      this.own = listedCoins(await res.text());
    } catch {
      return; // no such file, which is normal
    }
    if (this.own.length && this.own.length <= MAX_OWN) this.#showSite(this.own);
  }

  /** What happened to the buyers of the coin this website is for. */
  #showSite(own: Asset[]) {
    this.own = own.map(({ code, issuer }) => ({ code, issuer }));
    for (const asset of this.own) {
      this.coins.set(assetKey(asset), asset);
      this.#showInCorner(asset, false);
    }
  }

  #showInCorner(asset: Asset, byName: boolean) {
    const key = assetKey(asset);
    if (this.#cornerBadges.has(key) || this.#cornerBadges.size >= MAX_CORNER) return;
    if (!this.#corner) {
      this.#corner = document.createElement("div");
      this.#corner.dataset.whoGotOut = "corner";
      this.#corner.style.cssText =
        "all: initial; position: fixed; inset: auto 12px 12px auto; z-index: 2147483647; display: grid; gap: 6px; justify-items: end;";
      document.documentElement.append(this.#corner);
    }
    const badge = this.#badge(asset, byName, true);
    this.#cornerBadges.set(key, badge);
    this.#corner.append(badge.host);
    this.#lookUpOnceSeen(badge, key);
  }
}

let page: Page | null = null;

async function followPause() {
  const paused = (await pausedHosts()).includes(location.hostname);
  if (paused && page) {
    page.stop();
    page = null;
  } else if (!paused && !page) {
    page = new Page();
    page.start();
  }
}

// Our own website already shows all of this.
if (location.origin !== new URL(SITE).origin && document.body) {
  void followPause();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && PAUSED in changes) void followPause();
  });
  chrome.runtime.onMessage.addListener((message: PageRequest, _sender, answer: (a: PageAnswer) => void) => {
    if (message.type !== "page") return;
    // The page may itself be a coin's page on an explorer or exchange.
    const here = scanUrl(location.href);
    const coins = new Map(page?.coins);
    if (page && here?.kind === "asset") coins.set(assetKey(here.asset), here.asset);
    answer({ host: location.hostname, coins: [...coins.values()], accounts: [...(page?.accounts ?? [])], own: page?.own ?? [] });
  });
}
