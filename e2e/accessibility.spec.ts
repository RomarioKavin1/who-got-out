import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import coins from "../data/coins.json" with { type: "json" };

const coin = `/coin/${coins[0]!.code}-${coins[0]!.issuer}`;

for (const colorScheme of ["light", "dark"] as const) {
  for (const path of ["/", coin, "/coins", "/ask", "/try", "/how", "/nowhere"]) {
    test(`${path.split("-")[0]} has no accessibility problems in ${colorScheme} mode`, async ({ browser, baseURL }) => {
      const page = await (await browser.newContext({ colorScheme, baseURL, viewport: { width: 375, height: 800 } })).newPage();
      await page.goto(path);
      if (path === coin) await expect(page.getByText("Nobody has spoken yet.", { exact: false })).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits a phone").toBe(true);
    });
  }
}

test("a coin can be looked up with the keyboard alone", async ({ page }) => {
  await page.goto("/coins");
  await page.getByLabel("Look up a coin").focus();
  await page.keyboard.type(`${coins[0]!.code}:${coins[0]!.issuer}`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(coins[0]!.code);
});
