import { expect, test } from "@playwright/test";
import coins from "../data/coins.json" with { type: "json" };

const small = [...coins].sort((a, b) => a.trades - b.trades)[0]!;
const USDC = "USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

test.beforeEach(({ page }) => {
  page.on("pageerror", (e) => expect.soft(e.message, "error on the page").toBe(""));
});

test("home shows a real crowd, and what happened to each buyer", async ({ page }) => {
  await page.goto("/");
  const crowd = page.getByRole("img", { name: /accounts? that bought GREENLIGHT/ });
  await expect(crowd).toBeVisible();
  const box = (await crowd.boundingBox())!;
  await crowd.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByRole("status").filter({ hasText: /paid [\d,.]+ XLM and got/ })).toBeVisible();
  // The same without a mouse.
  await page.getByRole("button", { name: "Next buyer" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /paid [\d,.]+ XLM and got/ })).toBeVisible();
});

test("nobody can work out who spoke", async ({ page }) => {
  await page.goto("/");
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
  await expect(page.getByRole("img", { name: new RegExp(`^${small.buyers} circles`) })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What verified buyers say" })).toBeVisible();
});

test("search understands ids, links and names, and explains itself otherwise", async ({ page }) => {
  const search = async (text: string) => {
    await page.goto("/");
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
