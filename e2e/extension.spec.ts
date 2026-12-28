import { type BrowserContext, chromium, expect, type Page, test as base } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import coins from "../data/coins.json" with { type: "json" };

const measured = coins.find((c) => c.code === "GoogleSummit")!;
const ID = `${measured.code}:${measured.issuer}`;
const USDC = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const BADGE = "[data-who-got-out=badge]";
const PANEL = "[data-who-got-out=panel]";

/** A browser with the extension, where `show` serves a page at any address. */
const test = base.extend<{ context: BrowserContext; show: (html: string, url?: string, headers?: Record<string, string>) => Promise<Page> }>({
  context: async ({}, use) => {
    const dist = join(import.meta.dirname, "../apps/extension/dist");
    const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "wgo-")), {
      channel: "chromium",
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });
    await use(context);
    await context.close();
  },
  show: async ({ context }, use) => {
    await use(async (html, url = "https://shop.example/", headers = {}) => {
      await context.route(`${new URL(url).origin}/**`, (r) =>
        r.request().url() === url ? r.fulfill({ contentType: "text/html", body: html, headers }) : r.fulfill({ status: 404 }),
      );
      const page = await context.newPage();
      page.on("pageerror", (e) => expect.soft(e.message, "the page broke").toBe(""));
      await page.goto(url);
      return page;
    });
  },
});

/** The badge's text. Its insides are closed to the page, so read them the way a screen reader does. */
async function badgeNames(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  await cdp.detach();
  return nodes.map((n) => String(n.name?.value ?? "")).filter((n) => n.startsWith("Who Got Out."));
}
const clickBadge = (page: Page, n = 0) => page.locator(BADGE).nth(n).click();
const panelFrame = (page: Page) => page.frames().find((f) => f.url().includes("panel.html"));

test("badges a coin with its figures and leaves the page's own text alone", async ({ show }) => {
  const page = await show(`<p id="p">Buy <b>now</b>: ${ID} is live</p>`);
  await expect(page.locator(BADGE)).toHaveCount(1);
  expect(await badgeNames(page)).toEqual([expect.stringMatching(/GoogleSummit: \d+ of \d+ buyers got their money back so far/)]);
  expect(await page.locator("#p").evaluate((p) => p.childNodes.length)).toBe(4); // three before, plus the badge
  expect(await page.locator("#p").evaluate((p) => p.childNodes[2]!.nodeValue)).toBe(`: ${ID} is live`);
});

test("looks up coins it hasn't met, from live data", async ({ show }) => {
  const page = await show(`<p>${USDC}</p><p>NOPE:${measured.issuer}</p><p>Address:${measured.issuer}</p>`);
  await expect.poll(() => badgeNames(page)).toContainEqual(expect.stringContaining("USDC: Listed by circle.com"));
  await expect(page.locator(BADGE)).toHaveCount(1); // the other two aren't coins
});

test("opens details over the page, even under strict security rules, and closes with Escape", async ({ show }) => {
  const page = await show(`<div style="overflow:hidden;position:relative;z-index:9">${ID}</div>`, "https://strict.example/", {
    "content-security-policy": "default-src 'none'; frame-src 'none'; style-src 'none'",
    "x-frame-options": "DENY",
  });
  await clickBadge(page);
  await expect(page.locator(PANEL)).toBeVisible();
  await expect.poll(() => panelFrame(page)?.locator("h2").first().textContent()).toContain("got their money back");
  await panelFrame(page)!.getByText("More about GoogleSummit").click();
  await expect(panelFrame(page)!.getByText("What verified buyers say")).toBeVisible();
  await expect.poll(async () => (await page.locator(PANEL).boundingBox())!.height).toBeGreaterThan(300);
  // Not awaited: the panel is gone before the key comes up, and Playwright waits for a reply from it.
  void page.keyboard.press("Escape").catch(() => {});
  await expect(page.locator(PANEL)).toHaveCount(0);
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.whoGotOut)).toBe("badge");
});

test("a page can't take over the details panel", async ({ show }) => {
  const page = await show(`<p>${ID}</p><script>
    addEventListener("message", (e) => { document.title = "heard"; e.source.location = "https://evil.example/"; });
  </script>`);
  await clickBadge(page);
  await expect.poll(() => panelFrame(page)?.locator("h2").first().textContent()).toContain("got their money back");
  expect(await page.title()).not.toBe("heard");
  expect(await page.evaluate(() => window.length)).toBe(0); // the page can't even see the frame
});

test("a click outside closes the details; a click on a badge inside a link doesn't follow the link", async ({ show }) => {
  const page = await show(`<h1>Shop</h1><a href="https://stellar.expert/explorer/public/asset/${measured.code}-${measured.issuer}">chart</a>`);
  await expect(page.locator(BADGE)).toHaveCount(1);
  expect(await page.locator(BADGE).evaluate((b) => b.closest("a"))).toBeNull();
  await clickBadge(page);
  await expect(page.locator(PANEL)).toBeVisible();
  expect(page.url()).toBe("https://shop.example/");
  await page.locator("h1").click();
  await expect(page.locator(PANEL)).toHaveCount(0);
});

test("recognises a coin's own website", async ({ show }) => {
  const page = await show("<h1>The future of money</h1>", `https://www.${measured.profile.homeDomain}/`);
  await expect(page.locator("[data-who-got-out=corner]")).toBeVisible();
  expect(await badgeNames(page)).toEqual([expect.stringMatching(/GoogleSummit: \d+ of \d+ buyers got/)]);
});

test("recognises a new coin's website from the coin list it publishes", async ({ context, show }) => {
  const url = "https://brand-new.example/";
  const page = await show("<h1>Loading</h1>", url);
  await context.route(`${url}.well-known/stellar.toml`, (r) =>
    r.fulfill({ body: `[[CURRENCIES]]\ncode="${measured.code}"\nissuer="${measured.issuer}"\n` }),
  );
  await expect(page.locator("[data-who-got-out=corner]")).toHaveCount(0);
  await page.evaluate(() => (document.querySelector("h1")!.textContent = "Built on the Stellar network"));
  await expect(page.locator("[data-who-got-out=corner]")).toBeVisible();
});

test("names alone count only on pages about Stellar, and the details say it's only a name", async ({ show }) => {
  const plain = await show("<p>GoogleSummit was a great event</p>");
  await plain.waitForTimeout(1500);
  await expect(plain.locator(BADGE)).toHaveCount(0);
  const stellar = await show("<p>GoogleSummit presale!</p><p>Pay with XLM</p>", "https://promo.example/");
  await expect(stellar.locator(BADGE)).toHaveCount(1);
  await clickBadge(stellar);
  await expect.poll(() => panelFrame(stellar)?.locator(".notice").first().textContent()).toContain("only gives the name GoogleSummit");
});

test("doesn't give one coin's figures to another with the same name", async ({ show }) => {
  const other = `GoogleSummit-${USDC.split(":")[1]}`;
  const page = await show(`<h1>GoogleSummit</h1><p>Trade it on the Stellar network</p>`, `https://dex.example/asset/${other}`);
  await page.waitForTimeout(1500);
  await expect(page.locator(BADGE)).toHaveCount(0);
  const later = await show(`<h1>GoogleSummit</h1><p>On the Stellar network</p>`, "https://list.example/");
  await expect.poll(() => badgeNames(later)).toEqual([expect.stringContaining("A coin named GoogleSummit: ")]);
  await later.evaluate((t) => document.body.append(t), other); // now the page says which one it means
  await expect(later.locator(BADGE)).toHaveCount(0);
});

test("follows websites that change pages without loading", async ({ show }) => {
  const page = await show(`<div id="app" style="display:flex"></div>`);
  const some = coins.slice(0, 5);
  for (const c of some) {
    await page.evaluate(([code, issuer]) => {
      history.pushState(null, "", `/${code}`);
      document.getElementById("app")!.innerHTML = `<span style="display:flex">${code}:${issuer}</span>`;
    }, [c.code, c.issuer]);
    await expect.poll(() => badgeNames(page)).toEqual([expect.stringContaining(`Who Got Out. ${c.code}: `)]);
  }
});

test("survives a page that keeps rebuilding itself", async ({ show }) => {
  const page = await show(`<div id="app"></div><script>
    const a = document.getElementById("app"); let n = 0;
    setInterval(() => { a.textContent = ""; const p = document.createElement("p"); p.append("${ID} #" + n++); a.append(p); }, 200);
    const t = document.createTextNode("x"); document.body.append(t); let k = 0;
    setInterval(() => { t.nodeValue = "${USDC} " + k++; }, 200);
  </script>`);
  await page.waitForTimeout(4000);
  // Never more than one badge for each coin, however often the page changes.
  expect(await page.locator(BADGE).count()).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.querySelectorAll("#app p").length)).toBe(1);
});

test("stays out of fields people type in, and shows once per screen on repetitive pages", async ({ show }) => {
  const page = await show(`<textarea>${ID}</textarea><input value="${ID}"><div contenteditable="true">${ID}</div><div contenteditable="plaintext-only">${ID}</div>
    <table>${`<tr><td style="max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ID}</td></tr>`.repeat(20)}</table>`);
  await expect(page.locator(BADGE)).toHaveCount(1);
  const [badge, view] = await Promise.all([page.locator(BADGE).boundingBox(), page.viewportSize()]);
  expect(badge!.width).toBeGreaterThan(100); // not cut off by the narrow cell
  expect(badge!.x + badge!.width).toBeLessThanOrEqual(view!.width);
});

test("never moves a site's own layout: menus, icons, rows and grids", async ({ context, show }) => {
  const url = `https://explorer.example/asset/${measured.code}-${measured.issuer}`;
  const link = (text: string) => `<a href="${url}">${text}</a>`;
  const html = `<style>.row{display:flex;justify-content:space-between}.grid{display:grid;grid-template-columns:1fr 1fr}.float a{float:left}</style>
    <div class="float"><a href="#">menu</a><a href="/">home</a></div><nav>${link("in a menu")}</nav>${link("<i></i>")}
    <div class="row site">${link("in a row")}<b>right</b></div><div class="grid site">${link("in a grid")}<b>next</b><b>last</b></div>
    <table><tr class="site"><td>${link("cell")}</td><td>5</td></tr></table>`;
  const layout = (p: Page) =>
    p.evaluate(() => [...document.body.querySelectorAll("div,nav,.row *,.grid *")].map((e) => { const r = e.getBoundingClientRect(); return [e.tagName, r.x, r.y, r.width, r.height].join(); }));
  const page = await show(html, url);
  await expect(page.locator("[data-who-got-out=corner]")).toBeVisible();
  const withBadges = await layout(page);
  const plain = await context.browser()?.newPage() ?? (await context.newPage());
  await plain.setContent(html); // about:blank, where the extension doesn't run
  expect(withBadges).toEqual(await layout(plain));
});

test("the popup lists the page's coins and can pause a website", async ({ context, show }) => {
  const page = await show(`<p>${ID}</p><p>${measured.topSeller!.account}</p>`);
  await expect(page.locator(BADGE)).toHaveCount(1);
  const id = new URL((context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"))).url()).host;
  // A popup can't be opened by a test, so open its page in a tab and point it at the shop's tab.
  const popup = await context.newPage();
  await popup.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (async () => (await query({})).slice(-2, -1)) as unknown as typeof chrome.tabs.query;
  });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await expect(popup.getByRole("heading", { name: "Stellar coins on this page" })).toBeVisible();
  await popup.getByRole("button", { name: "Has it issued coins?" }).click();
  await expect(popup.getByText("It hasn't issued any coins.")).toBeVisible();
  await popup.getByLabel("Show badges on shop.example").uncheck();
  await expect(page.locator(BADGE)).toHaveCount(0);
  await popup.getByLabel("Show badges on shop.example").check();
  await expect(page.locator(BADGE)).toHaveCount(1);
  await popup.getByRole("button", { name: /^GoogleSummit/ }).click();
  await expect(popup.getByRole("heading", { level: 2 }).first()).toContainText("got their money back");
});

test("keeps an eye on a coin, and says so when it gets harder to sell", async ({ context, show }) => {
  const page = await show(`<p>${ID}</p>`);
  await clickBadge(page);
  const panel = await expect.poll(() => panelFrame(page)).toBeTruthy().then(() => panelFrame(page)!);
  const watch = panel.getByRole("button", { name: "Keep an eye on it" });
  await watch.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500); // as long as a person needs to see it: clicks before that are refused
  await watch.click();
  await expect(panel.getByRole("button", { name: "Stop keeping an eye on it" })).toBeVisible();

  const worker = context.serviceWorkers()[0]!;
  const icon = () => worker.evaluate(() => chrome.action.getBadgeText({}));
  expect((await worker.evaluate(() => chrome.alarms.getAll())).map((a) => [a.name, a.periodInMinutes])).toEqual([["watch", 60]]);
  expect(await icon()).toBe("");
  // Pretend it was three times better when they started, then let the real alarm check the real coin.
  const before = await worker.evaluate(async () => {
    const { watched } = (await chrome.storage.local.get("watched")) as { watched: { then: { left: string }; now: { left: string; at: number } }[] };
    watched[0]!.then.left = String(Number(watched[0]!.now.left) * 3);
    watched[0]!.now.left = watched[0]!.then.left;
    await chrome.storage.local.set({ watched });
    await chrome.alarms.create("watch", { when: Date.now(), periodInMinutes: 60 });
    return watched[0]!.now.at;
  });
  expect(before).toBeGreaterThan(0);
  await expect.poll(icon, { timeout: 60_000 }).toBe("1");

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
  await expect(popup.getByText(/^Buy with 100 XLM and sell straight back: you'd have had about [\d.,]+ XLM left\. Now you'd have about/)).toBeVisible();
  await popup.getByRole("button", { name: "Got it" }).click();
  await expect(popup.getByRole("button", { name: "Got it" })).toHaveCount(0);
  expect(await icon()).toBe("");
  await popup.getByRole("button", { name: "Check now" }).click();
  await expect(popup.getByRole("button", { name: "Check now" })).toBeEnabled();
  await popup.getByRole("button", { name: /^GoogleSummit/ }).last().click();
  await popup.getByRole("button", { name: "Stop keeping an eye on it" }).click();
  await expect(popup.getByRole("button", { name: "Keep an eye on it" })).toBeVisible();
  expect(await worker.evaluate(() => chrome.alarms.getAll())).toEqual([]);
});

test("copies a reply from the panel, even where the website forbids copying", async ({ show }) => {
  const page = await show(`<p>${ID}</p>`, "https://locked.example/", { "permissions-policy": "clipboard-write=()" });
  await clickBadge(page);
  await expect.poll(() => panelFrame(page)).toBeTruthy();
  const panel = panelFrame(page)!;
  await panel.getByRole("button", { name: "Copy a reply" }).click();
  await expect(panel.getByText(`The exact coin: ${ID}`)).toBeVisible();
  await expect(panel.getByText(/^(Copied\.|Your browser didn’t allow copying here)/)).toBeVisible();
});

test("a huge block of coins can't freeze the page", async ({ show }) => {
  const some = coins.map((c) => `${c.code}:${c.issuer}`);
  const page = await show(`<p>Pay with XLM</p><p id="big">${Array.from({ length: 4000 }, (_, i) => some[i % some.length]).join(" ")}</p>${some.map((id) => `<p style="height:100vh">${id}</p>`).join("").repeat(2)}`);
  await expect(page.locator(BADGE).first()).toBeAttached();
  const longest = await page.evaluate(
    () => new Promise<number>((done) => {
      let max = 0;
      new PerformanceObserver((l) => l.getEntries().forEach((e) => (max = Math.max(max, e.duration)))).observe({ type: "longtask", buffered: true });
      setTimeout(() => done(max), 3000);
    }),
  );
  expect(longest).toBeLessThan(1500);
  expect(await page.locator(BADGE).count()).toBeLessThanOrEqual(50);
});

test("no website, or group of them, can use up the visitor's lookups", async ({ context, show }) => {
  let asked = 0;
  await context.route("https://horizon.stellar.org/**", (r) => {
    if (r.request().url().includes("/assets?")) asked++;
    return r.fulfill({ json: { _embedded: { records: [] } } });
  });
  const accounts = [...new Set(coins.flatMap((c) => [c.issuer, c.topSeller!.account]))].slice(0, 45);
  for (const site of ["a", "b"]) {
    const page = await show("<div id=app></div>", `https://${site}.example/`);
    await page.evaluate(async (accounts) => {
      for (let i = 0; i < accounts.length; i += 5) {
        history.pushState(null, "", `/${i}`);
        document.getElementById("app")!.innerHTML = accounts.slice(i, i + 5).map((a) => `<p>${location.hostname[0]}X${i}:${a}</p>`).join("");
        await new Promise((r) => setTimeout(r, 700));
      }
    }, accounts);
  }
  expect(asked).toBeGreaterThan(20);
  expect(asked).toBeLessThanOrEqual(60);
});

test("a website can't trick someone into keeping an eye on a coin", async ({ context, show }) => {
  const page = await show(`<p>${ID}</p>`);
  await clickBadge(page);
  await expect.poll(() => panelFrame(page)).toBeTruthy();
  const button = panelFrame(page)!.getByRole("button", { name: "Keep an eye on it" });
  await button.scrollIntoViewIfNeeded();
  const style = await page.addStyleTag({ content: "[data-who-got-out=panel]{opacity:.02!important}" });
  await page.waitForTimeout(500);
  await button.click();
  await expect(panelFrame(page)!.getByText("may be covering this button", { exact: false })).toBeAttached();
  const watched = () => context.serviceWorkers()[0]!.evaluate(async () => ((await chrome.storage.local.get("watched")).watched as unknown[] | undefined)?.length ?? 0);
  expect(await watched()).toBe(0);
  // Seen properly, it works.
  await style.evaluate((s) => (s as Element).remove());
  await page.waitForTimeout(500);
  await button.click();
  await expect.poll(watched, { timeout: 30_000 }).toBe(1);
});
