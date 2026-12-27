import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import coins from "../data/coins.json" with { type: "json" };

const small = [...coins].sort((a, b) => a.trades - b.trades)[0]!;
/** The one the front page is about. */
const first = coins.find((c) => c.code === "XMAS")!;
const USDC = "USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

test.beforeEach(({ page }) => {
  page.on("pageerror", (e) => expect.soft(e.message, "error on the page").toBe(""));
});

test("the front page answers a message the way the extension does", async ({ page }) => {
  await page.goto("/");
  const badge = page.getByRole("button", { name: new RegExp(`^A coin named ${first.code}: ${first.out} of ${first.buyers} buyers got`) });
  await badge.click();
  const panel = page.getByRole("region", { name: `Who Got Out: ${first.code}` });
  await expect(panel.getByRole("heading", { name: `${first.buyers} accounts bought` })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "What verified buyers say" })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(badge).toBeFocused();
});

test("the front page reads whatever you paste", async ({ page }) => {
  await page.goto("/");
  const say = async (text: string) => {
    await page.getByLabel("Paste a message").fill(text);
    await page.getByRole("button", { name: "Read it" }).click();
  };
  await say(`Look at https://stellar.expert/explorer/public/asset/${USDC}-1 and $${small.code} today`);
  await expect(page.getByRole("button", { name: "USDC: Listed by circle.com" })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`${small.code}: ${small.out} of ${small.buyers} buyers? got`) })).toBeVisible();
  // The buyback is about the coin whose crowd is on show, not whichever came first.
  await expect(page.getByText(`Would you buy ${small.code} back from me`, { exact: false })).toBeVisible();
  await say("buy greenlight now");
  await expect(page.getByRole("button", { name: /^A coin named GREENLIGHT/ })).toBeVisible();
  await say("hey bro buy AQUA now its going up");
  await expect(page.getByRole("button", { name: "A coin named AQUA: Listed by aqua.network" })).toBeVisible();
  await expect(page.getByText(/^Would you buy AQUA back from me/)).toBeVisible();
  await say("Lunch at one?");
  await expect(page.getByText("We don’t recognise a Stellar coin", { exact: false })).toBeVisible();
});

test("you can be any of the buyers, and see how it went for them", async ({ page }) => {
  await page.goto("/");
  const crowd = page.getByRole("img", { name: new RegExp(`^${first.buyers} dots, .* ${first.out} got their money back`) });
  const box = (await crowd.boundingBox())!;
  await crowd.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByText(/^You’d have paid [\d,.]+ XLM and got (nothing|[\d,.]+ XLM) back so far/)).toBeVisible();
  // The same without a mouse.
  await page.getByRole("button", { name: "Be someone else" }).press("Enter");
  await expect(page.getByText(/^You’d have paid/)).toBeVisible();
});

test("what you'd get back today, for the amount you'd spend", async ({ page }) => {
  await page.goto("/");
  const trip = page.getByRole("region", { name: "If you bought now" });
  await expect(trip.getByRole("button", { name: "100 XLM" })).toHaveAttribute("aria-pressed", "true");
  await expect(trip.getByRole("status")).toContainText(/100 XLM/, { timeout: 30_000 });
  await trip.getByRole("button", { name: "10 XLM", exact: true }).click();
  await expect(trip.getByRole("status")).toContainText(/ 10 XLM/, { timeout: 30_000 });
});

test("prices that can't be read aren't called a missing market", async ({ page }) => {
  await page.route("**/paths/strict-send?**", (r) => r.fulfill({ status: 400 }));
  await page.goto("/");
  const trip = page.getByRole("region", { name: "If you bought now" });
  await expect(trip.getByText("data server answered 400", { exact: false })).toBeVisible();
  await page.unroute("**/paths/strict-send?**");
  await trip.getByRole("button", { name: "Try again" }).click();
  await expect(trip.getByRole("status")).toContainText(/100 XLM/, { timeout: 30_000 });
});

test("the extension can be downloaded from the site", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "the browser extension" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download the extension" }).click()]);
  const files = Object.keys(unzipSync(new Uint8Array(readFileSync(await download.path()))));
  expect(files).toEqual(expect.arrayContaining(["who-got-out/manifest.json", "who-got-out/content.js", "who-got-out/panel.html"]));
});

test("nobody can work out who spoke", async ({ page }) => {
  await page.goto("/try");
  const crowd = page.getByRole("img", { name: /any of them could have said it/ });
  await crowd.scrollIntoViewIfNeeded();
  const box = (await crowd.boundingBox())!;
  await crowd.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByText(/^(Could be|Not) G/)).toBeVisible();
});

test("the coin list leads to a coin", async ({ page }) => {
  await page.goto("/coins");
  await expect(page.getByRole("row")).toHaveCount(coins.length + 1);
  await page.getByRole("link", { name: small.code, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(small.code);
  await expect(page.getByRole("heading", { level: 2 })).toContainText(`${small.buyers.toLocaleString("en")} accounts bought`);
  await expect(page.getByRole("img", { name: new RegExp(`^${small.buyers} dots`) })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What verified buyers say" })).toBeVisible();
});

test("search understands ids, links and names, and explains itself otherwise", async ({ page }) => {
  const search = async (text: string) => {
    await page.goto("/coins");
    await page.getByLabel("Look up a coin").fill(text);
    await page.getByRole("button", { name: "Look up" }).click();
  };
  await search(`https://stellar.expert/explorer/public/asset/${USDC}-1`);
  await expect(page).toHaveURL(new RegExp(USDC));
  await search("usdc");
  await expect(page).toHaveURL(new RegExp(USDC));
  await search(`${small.code}:${small.issuer}`);
  await expect(page).toHaveURL(new RegExp(small.issuer));
  await search("");
  await expect(page.getByRole("status").filter({ hasText: "Type or" })).toContainText("Type or paste a coin first");
  await search("nothing like a coin");
  await expect(page.getByRole("status").filter({ hasText: "No coin found" })).toContainText("No coin found");
});

test("a widely held coin gets facts, not a count", async ({ page }) => {
  await page.goto(`/coin/${USDC}`);
  await expect(page.getByText("circle.com lists this coin as its own", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("USDC has too many trades to add up here.");
});

test("a coin borrowing a well-known name is pointed out", async ({ page }) => {
  // A real mainnet coin called USDC, from another issuer.
  await page.goto("/coin/USDC-GAVU7F5JQFKGWNJXAEML466TBS6J6APVWRWOVN5KWOTPBPMRFJF2NX5Y");
  await expect(page.getByText("This isn't the USDC most people hold", { exact: false })).toBeVisible();
});

test("broken addresses are explained", async ({ page }) => {
  await page.goto("/coin/USDC-GAVU7F");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("That isn't a Stellar coin");
  await page.goto("/nowhere");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("There's nothing at this address");
});

test("works with saved data blocked", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("blocked", "SecurityError"); } }));
  await page.goto(`/coin/${small.code}-${small.issuer}`);
  await expect(page.getByRole("button", { name: "Connect my wallet" })).toBeVisible();
});

test("an issuer's website that never answers doesn't hold up the figures", async ({ page }) => {
  await page.route("**/.well-known/stellar.toml", () => {}); // never answered
  await page.goto("/coin/USDC-GAVU7F5JQFKGWNJXAEML466TBS6J6APVWRWOVN5KWOTPBPMRFJF2NX5Y");
  await expect(page.getByRole("heading", { level: 2 })).toBeVisible({ timeout: 15_000 });
});

test("the visitor's browser can rebuild the buyer list and match the contract", async ({ page }) => {
  await page.goto(`/coin/${small.code}-${small.issuer}`);
  await page.getByRole("button", { name: "Check it myself" }).click();
  await expect(page.getByText("It matches the list in the contract exactly", { exact: false })).toBeVisible({ timeout: 60_000 });
});

test("a visitor can make a coin, speak as a buyer, and gets refused when cheating", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/try");
  await page.getByRole("button", { name: /^Start/ }).click();
  await expect(page.getByRole("heading", { name: "Which one are you?" })).toBeVisible({ timeout: 170_000 });
  await expect(page.getByText("You paid 300 XLM and got nothing back.")).toBeVisible();
  await page.getByRole("button", { name: "Be someone else" }).click();
  await expect(page.getByText("You paid 80 XLM and got nothing back.")).toBeVisible();
  await page.getByLabel("It wasn't what it claimed to be").check();
  await page.getByRole("button", { name: "Say it" }).click();
  await expect(page.getByText("The contract accepted it", { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/To everyone else, it's one of [67] buyers/)).toBeVisible();
  for (const [name, reason] of [
    ["Join without having bought", "aren't in the buyer list"],
    ["Lie about how much came back", "aren't in the buyer list"],
    ["Change what a buyer said", "doesn't match this statement"],
    ["Speak twice", "already spoken"],
  ] as const) {
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("listitem").filter({ has: page.getByRole("button", { name }) })).toContainText(reason, { timeout: 60_000 });
  }
  await expect(page.getByRole("link", { name: "look up a real coin" })).toBeVisible();
});

test("two people make a deal, and it pays although the seller froze the coins", async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  await page.goto("/");
  
  const slider = page.getByRole("slider");
  await slider.press("End");
  await expect(page.getByLabel("They’d buy it back for")).toHaveValue("100");
  await page.getByLabel("They’d buy it back for").fill("80");
  await expect(slider).toHaveValue("80");
  await expect(page.getByText(`Would you buy ${first.code} back from me for 80 XLM?`)).toBeVisible();
  await expect(page.getByText("20 you could lose")).toBeVisible();
  await page.getByRole("button", { name: "Get a link to send them" }).click();
  const link = await page.getByLabel("Send them this link").inputValue({ timeout: 90_000 });

  // Someone else, in a browser that knows nothing about this.
  const them = await (await browser.newContext({ baseURL })).newPage();
  await them.goto(link);
  await expect(them.getByRole("heading", { level: 1 })).toHaveText("Would you buy it back from me for 80 XLM?");
  await expect(them.getByText("even if they’re frozen", { exact: false })).toBeVisible();
  await them.getByRole("button", { name: "Lock 80 XLM" }).click();
  await expect(them.getByText("Your 80 XLM is locked.")).toBeVisible({ timeout: 60_000 });

  // The buyer's page notices by itself.
  await expect(page.getByText("80 XLM is locked. You could still lose 20.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("They haven’t shown that they bought it.")).toBeVisible();
  await page.getByRole("button", { name: "Try to take it out early" }).click();
  await expect(page.getByText("Refused: The buyer still has time", { exact: false })).toBeVisible();
  const wait = { timeout: 60_000 };
  await page.getByRole("button", { name: "Buy it for 100 XLM" }).click();
  await page.getByRole("button", { name: "Hand the coins over" }).click(wait);
  await expect(page.getByRole("button", { name: "Sell it to them" })).toBeVisible(wait);

  // Closing the page loses nothing.
  await page.reload();
  await page.getByRole("button", { name: "Freeze the coins" }).click(wait);
  await expect(page.getByText("The issuer froze the coins, so nobody else", { exact: false })).toBeVisible(wait);
  await page.getByRole("button", { name: "Sell it to them for 80 XLM" }).click();
  await expect(page.getByText("You got 80 of your 100 XLM back.")).toBeVisible(wait);
  await expect(them.getByText("you paid 80 XLM as promised", { exact: false })).toBeVisible({ timeout: 30_000 });
});

test("whoever answers can prove they bought the coin, and the buyer can call it off", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/ask");
  await page.getByLabel("They’d buy it back for").fill("101");
  await expect(page.getByRole("button", { name: "Get a link to send them" })).toBeDisabled();
  await page.getByLabel("They’d buy it back for").fill("50");
  await page.getByRole("button", { name: "Get a link to send them" }).click();
  await expect(page.getByRole("button", { name: "Getting the proof ready…" })).toBeVisible({ timeout: 90_000 });
  // Closing the page while the earlier buyers are signing up loses nothing.
  await page.reload();
  await page.getByRole("button", { name: "prove they bought it too" }).click({ timeout: 170_000 });
  await expect(page.getByText("They proved they bought this coin too, and got back under 10%.")).toBeVisible({ timeout: 60_000 });
  const wait = { timeout: 60_000 };
  await page.getByRole("button", { name: "Buy it for 100 XLM" }).click();
  await page.getByRole("button", { name: "Hand the coins over" }).click(wait);
  await page.getByRole("button", { name: "Keep the coins instead" }).click(wait);
  await page.getByRole("button", { name: "Get your coins back" }).click(wait);
  await expect(page.getByRole("button", { name: "Get your coins back" })).toBeHidden(wait);
  await expect(page.getByText("The coins are yours, and their money went back to them.")).toBeVisible();
});

test("a link to a question nobody asked is explained", async ({ page }) => {
  for (const id of ["1", "nonsense"]) {
    await page.goto(`/ask/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nobody has asked this");
  }
});

test("a buyer's way out, your own, and a reply to paste back", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Pick one for me" }).click();
  await expect(page.getByText(/^That account (still has|has no|no longer)/)).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: "Copy a reply" }).click();
  const reply = await page.evaluate(() => navigator.clipboard.readText());
  expect(reply).toMatch(new RegExp(`^Before I buy ${first.code}: ${first.buyers} accounts had bought it by `));
  expect(reply).toContain(`The exact coin: ${first.code}:${first.issuer}`); // no link while the site only runs here
  await expect(page.getByText("Copied. Paste it where they told you to buy.")).toBeVisible();

  await page.getByText("Already hold it?", { exact: false }).click();
  const address = page.getByLabel("Your Stellar address");
  await address.fill("GNOTANADDRESS");
  await address.press("Enter");
  await expect(page.getByText("That isn’t a Stellar address.", { exact: false })).toBeVisible();
  await address.fill(first.issuer);
  await address.press("Enter");
  await expect(page.getByText(`You have no ${first.code} in that account now.`)).toBeVisible();
});
