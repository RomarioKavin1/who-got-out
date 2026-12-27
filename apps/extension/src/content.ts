// Runs on every page: finds Stellar coins and puts a badge beside them. The reading happens here, on this
// device. Only the ids of coins it finds are looked up, and those are public.
import { type Asset, assetKey, type Found, listedCoins, scanUrl } from "@who-got-out/core/scan";
import { Badge, hideButton, place } from "./badge.ts";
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
const NARROW = 600;
/** Each badge makes the browser lay the page out again. */
const MAX_BADGES = 50;
/** Plenty for the popup. Live feeds can name thousands. */
const MAX_ACCOUNTS = 100;
const NOT_A_COIN = "no such coin on Stellar";

const host = location.hostname.replace(/^www\./, "");
const measured = new Map(MEASURED.map((m) => [assetKey(m), m]));
const names = new Map<string, Asset[]>();
for (const { code, issuer } of MEASURED) names.set(code, [...(names.get(code) ?? []), { code, issuer }]);

/** Where a coin was found. Null for a coin the whole website is about. */
type Source = Text | HTMLAnchorElement | null;
interface Placed {
  asset: Asset;
  badge: Badge;
  source: Source;
  byName: boolean;
}

/** Pages change under us, so check that a coin is still where we found it. */
const stillThere = (source: Source, { code }: Asset) =>
  !source || (source.isConnected && (source instanceof Text ? source.data : source.href).includes(code));

/** One page view. Websites that swap pages without loading get a new one each time. */
class Page {
  readonly #coins = new Map<string, { asset: Asset; source: Source }>();
  readonly #accounts = new Set<string>();
  own: Asset[] = [];
  #placed: Placed[] = [];
  readonly #texts = new Map<string, string>();
  readonly #finder = new Finder(names, (found, node) => this.#found(found, node));
  /** A coin is looked up once its badge is on screen. */
  readonly #visible = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      this.#visible.unobserve(e.target);
      const p = this.#placed.find((p) => p.badge.host === e.target);
      if (p) void this.#lookUp(p.asset);
    }
  });
  #lookups = 0;
  readonly #corner = document.createElement("div");
  /** For this page view. The popup can switch a whole website off. */
  #cornerHidden = false;

  start() {
    this.#corner.dataset.whoGotOut = "corner";
    this.#corner.style.cssText =
      "all: initial; position: fixed; inset: auto 12px 12px auto; z-index: 2147483647; display: grid; gap: 6px; justify-items: end;";
    const here = scanUrl(location.href);
    if (here?.kind === "asset") this.#coins.set(assetKey(here.asset), { asset: here.asset, source: null });
    const own = MEASURED.filter((m) => m.domain === host);
    if (own.length) this.#showSite(own);
    this.#finder.onAboutStellar = () => {
      if (!own.length) void this.#readToml();
    };
    this.#finder.onSettled = () => this.#tidy();
    this.#finder.start();
  }

  stop() {
    this.#stopped = true;
    this.#finder.stop();
    this.#visible.disconnect();
    closePanel();
    this.#corner.remove();
    for (const p of this.#placed) p.badge.host.remove();
  }
  #stopped = false;

  /** What's on the page now, for the popup. */
  get coins(): Asset[] {
    this.#tidy();
    return [...this.#coins.values()].map((c) => c.asset);
  }
  get accounts(): string[] {
    return [...this.#accounts];
  }

  #found(found: Found, node: Text | HTMLAnchorElement) {
    if (found.kind === "account") {
      if (this.#accounts.size < MAX_ACCOUNTS) this.#accounts.add(found.account);
      return;
    }
    let asset: Asset;
    let byName = false;
    if (found.kind === "asset") {
      asset = found.asset;
      // The page does say which coin it means by this name, so a guess from the name alone is wrong.
      this.#remove((p) => p.byName && p.asset.code === asset.code && p.asset.issuer !== asset.issuer);
    } else {
      const onPage = [...this.#coins.values()].filter((c) => c.asset.code === found.code && !this.#guessed.has(assetKey(c.asset)));
      const known = found.assets.find((a) => onPage.some((c) => c.asset.issuer === a.issuer));
      if (onPage.length && !known) return;
      byName = !known;
      asset = known ?? found.assets[0]!;
    }
    const key = assetKey(asset);
    if (byName) this.#guessed.add(key);
    else this.#guessed.delete(key);
    if (this.#coins.get(key)?.source !== null) this.#coins.set(key, { asset, source: node });
    if (this.#texts.get(key) === NOT_A_COIN || this.#placed.length >= MAX_BADGES) return;

    const y = (node instanceof Text ? node.parentElement! : node).getBoundingClientRect().top;
    // One badge per screenful: a trading page can name the same coin on every row.
    const near = (p: Placed) => p.badge.host.isConnected && Math.abs(p.badge.host.getBoundingClientRect().top - y) < innerHeight;
    if (this.#placed.some((p) => assetKey(p.asset) === key && p.badge.host.parentElement !== this.#corner && near(p))) return;
    const badge = this.#badge(asset, byName);
    const where = place(badge.host, node);
    if (where === "no-room") this.#showInCorner(asset, byName, node);
    if (where === "placed") this.#track({ asset, badge, source: node, byName });
  }
  /** Coins the page only named. */
  readonly #guessed = new Set<string>();

  #badge(asset: Asset, byName: boolean, corner = false): Badge {
    const badge = new Badge(
      asset,
      (anchor) => {
        void this.#lookUp(asset, true);
        openPanel(asset, anchor, byName);
      },
      corner,
    );
    this.#say({ asset, badge, byName });
    return badge;
  }

  #track(p: Placed) {
    this.#placed.push(p);
    if (!this.#texts.has(assetKey(p.asset))) this.#visible.observe(p.badge.host);
  }

  #say({ asset, badge, byName }: Pick<Placed, "asset" | "badge" | "byName">) {
    const key = assetKey(asset);
    const text = measured.get(key)?.badge ?? this.#texts.get(key);
    if (text) this.#texts.set(key, text);
    badge.say(byName ? `A coin named ${asset.code}` : asset.code, text ?? "see its buyers");
  }

  #remove(which: (p: Placed) => boolean) {
    const gone = new Set(this.#placed.filter(which));
    if (!gone.size) return;
    for (const p of gone) p.badge.host.remove();
    this.#placed = this.#placed.filter((p) => !gone.has(p));
  }

  /** Clears away what the page no longer shows. */
  #tidy() {
    this.#remove((p) => !p.badge.host.isConnected || !stillThere(p.source, p.asset));
    for (const [key, c] of this.#coins) if (!stillThere(c.source, c.asset)) this.#coins.delete(key);
  }

  async #lookUp(asset: Asset, asked = false) {
    const key = assetKey(asset);
    if (this.#texts.has(key) || (!asked && this.#lookups >= MAX_LOOKUPS)) return;
    this.#lookups++;
    let answer: BadgeAnswer;
    try {
      answer = await chrome.runtime.sendMessage<BadgeRequest, BadgeAnswer>({ type: "badge", asset, asked });
    } catch {
      return; // the extension was updated or removed while this page was open
    }
    // On failure the badge keeps inviting a click; the panel then explains and offers a retry.
    if (this.#stopped || "error" in answer) return;
    this.#texts.set(key, answer.text ?? NOT_A_COIN);
    const same = (p: Placed) => assetKey(p.asset) === key;
    // Not a coin after all, just text shaped like one. The popup still lists it.
    if (answer.text === null && !asked) return this.#remove(same);
    this.#placed.filter(same).forEach((p) => this.#say(p));
  }

  /** Stellar websites list their own coins in a public file. It's on the site already being visited. */
  async #readToml() {
    let own: Asset[];
    try {
      const res = await fetch(`${location.origin}/.well-known/stellar.toml`, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(5000) });
      if (!res.ok) return;
      own = listedCoins((await res.text()).slice(0, 100 * 1024));
    } catch {
      return; // no such file, which is normal
    }
    if (this.#stopped) return;
    if (own.length && own.length <= MAX_OWN) this.#showSite(own);
    else this.own = own;
  }

  /** What happened to the buyers of the coin this website is for. */
  #showSite(own: Asset[]) {
    this.own = own.map(({ code, issuer }) => ({ code, issuer }));
    for (const asset of this.own) {
      this.#coins.set(assetKey(asset), { asset, source: null });
      this.#showInCorner(asset, false, null);
    }
  }

  #showInCorner(asset: Asset, byName: boolean, source: Source) {
    const inCorner = this.#placed.filter((p) => p.badge.host.parentElement === this.#corner);
    if (this.#cornerHidden || inCorner.length >= (innerWidth < NARROW ? 1 : MAX_CORNER) || inCorner.some((p) => assetKey(p.asset) === assetKey(asset))) return;
    if (!this.#corner.isConnected) {
      this.#corner.replaceChildren(hideButton(() => {
        this.#cornerHidden = true;
        this.#remove((p) => p.badge.host.parentElement === this.#corner);
        this.#corner.remove();
      }));
      document.documentElement.append(this.#corner);
    }
    const badge = this.#badge(asset, byName, true);
    this.#corner.append(badge.host);
    this.#track({ asset, badge, source, byName });
  }
}

let page: Page | null = null;
let shown = "";

/** The address without an in-page jump (#section), which isn't a new page. Some sites route with #/. */
const address = () => (/^#[/!]/.test(location.hash) ? location.href : location.href.replace(/#.*/, ""));

function begin() {
  page?.stop();
  shown = address();
  page = new Page();
  page.start();
}

async function followPause() {
  const paused = (await pausedHosts()).includes(location.hostname);
  if (paused && page) {
    page.stop();
    page = null;
  } else if (!paused && !page) begin();
}

const answerPopup = (answer: () => PageAnswer) =>
  chrome.runtime.onMessage.addListener((message: PageRequest, _sender, send: (a: PageAnswer) => void) => {
    if (message.type === "page") send(answer());
  });

// Our own website already shows all of this.
if (location.origin === new URL(SITE).origin) {
  answerPopup(() => ({ host: location.hostname, coins: [], accounts: [], own: [], ours: true }));
} else if (document.body) {
  void followPause();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && PAUSED in changes) void followPause();
  });
  navigation.addEventListener("currententrychange", () => {
    if (page && address() !== shown) begin();
  });
  answerPopup(() => ({ host: location.hostname, coins: page?.coins ?? [], accounts: page?.accounts ?? [], own: page?.own ?? [] }));
}
